"""Fergie as an MCP server, so people can ask their own AI assistant about the town.

The Model Context Protocol (https://modelcontextprotocol.io) lets an assistant such as Claude call tools on a
server. This one speaks MCP's Streamable HTTP transport at POST /mcp, answering each JSON-RPC message with JSON.

Every tool is read-only and goes through the site's own public API in the same process, so an assistant sees
exactly what a visitor with no account sees: the same facts, the same "not known", the same privacy limits.
Nothing here can post, edit, sign in or see anyone's account. Each answer links back to the page it came from,
so people can check it and reach the business directly.
"""
import json
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, Response

from app.core.config import settings
from app.services.amenities import FILTERS as AMENITIES
from app.services.ratelimit import limit

router = APIRouter(tags=["mcp"])

PROTOCOL_VERSIONS = ("2025-06-18", "2025-03-26", "2024-11-05")
SERVER = {"name": "fergie", "title": "Fergie, Ontario", "version": "1.0.0"}
INSTRUCTIONS = (
    "Fergie is a small town in Ontario. These tools read its public directory of local businesses, its events, "
    "town notices, local news headlines and community groups. Facts carry their source and date; 'not known' means "
    "the listing doesn't say, so don't guess. Send people to the business's own phone, website or page to act."
)
DAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")


def _site() -> str:
    """The public website, for links back. Production lists it first in CORS_ORIGINS."""
    return settings.cors_origins.split(",")[0].strip().rstrip("/") or "http://localhost:3000"


async def _api(request: Request, path: str, params: dict | None = None):
    """Call the public API in this same process, with no account, exactly as a visitor's browser would."""
    query = urlencode([(k, v) for k, vs in (params or {}).items() for v in (vs if isinstance(vs, list) else [vs])
                       if v not in (None, "", [])])
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=request.app), base_url="http://fergie.internal") as client:
        res = await client.get(f"/api/v1{path}" + (f"?{query}" if query else ""))
    if res.status_code == 404:
        raise ToolError("Nothing found with that id. Search first to get one.")
    if res.status_code >= 400:
        raise ToolError(f"The town's site couldn't answer that ({res.status_code}).")
    return res.json()


class ToolError(Exception):
    """A problem the assistant should read and explain, not a protocol failure."""


def _hours(b: dict) -> str:
    if b.get("status") == "closed":
        return "Closed permanently"
    hours = b.get("hours")
    if not hours:
        return "Hours not known"
    week = "; ".join(f"{d.capitalize()} " + (", ".join(f"{o}-{c}" for o, c in hours.get(d) or []) or "closed") for d in DAYS)
    today = b.get("today") or {}
    now = {True: "open now", False: "closed now", None: "open now unknown"}[b.get("open_now")]
    extra = f" Today: {today['note']}." if today.get("note") else ""
    season = b.get("seasonal")
    if season:
        extra += f" Open seasonally from {season['open_from']} to {season['open_to']} (MM-DD)."
    return f"{now}. {week}.{extra}"


def _business_line(b: dict) -> dict:
    a = b.get("address") or {}
    return {"id": b["id"], "name": b["name"], "kind": b.get("subcategory") or b.get("category"),
            "address": ", ".join(x for x in (a.get("street"), a.get("town") or "Fergie") if x),
            "phone": b.get("phone"), "website": b.get("website"), "open_now": b.get("open_now"),
            "page": f"{_site()}/businesses/{b['id']}"}


# ---- Tools ---------------------------------------------------------------

async def search_businesses(request: Request, query: str = "", category: str = "", open_now: bool = False,
                            offers: list[str] | None = None, limit_: int = 10) -> dict:
    res = await _api(request, "/businesses", {"q": query, "category": category, "open": "true" if open_now else None,
                                              "amenity": offers or [], "limit": max(1, min(int(limit_), 25))})
    return {"total": res["total"], "businesses": [_business_line(b) for b in res["items"]],
            "note": "In the site's own order, which no business can pay to change."}


async def get_business(request: Request, business_id: str) -> dict:
    b = await _api(request, f"/businesses/{business_id}")
    facts = await _api(request, f"/businesses/{business_id}/facts")
    offered = [k for k, (path, on) in AMENITIES.items() if _attr(b.get("attributes"), path) in on]
    return {**_business_line(b), "description": b.get("description"), "status": b.get("status"),
            "hours": _hours(b), "booking": b.get("booking_url"), "price": b.get("price_level"),
            "offers": offered or "not listed", "languages": b.get("languages"), "area_served": b.get("area_served"),
            "owner_message": (b.get("owner_content") or {}).get("text"), "deals_now": [d.get("text") for d in b.get("live_deals") or []],
            "verified_owner": b.get("claim_status") == "verified", "note": b.get("data_note"),
            "sources": {k: f"{v.get('source')}, {v.get('as_of')}" for k, v in (facts.get("sources") or {}).items()}}


def _attr(attrs: dict | None, path: str):
    d = attrs
    for part in path.split("."):
        d = d.get(part) if isinstance(d, dict) else None
    return str(d)


async def list_categories(request: Request) -> dict:
    return {"categories": [{"id": c["id"], "name": c["name"], "businesses": c.get("count")} for c in await _api(request, "/categories")]}


def _event_line(e: dict) -> dict:
    v = e.get("venue") or {}
    return {"id": e["id"], "title": e["title"], "starts": e["starts"], "ends": e.get("ends"), "status": e.get("event_status"),
            "where": e.get("location_text") or v.get("name") or ("Online" if e.get("attendance_mode") == "online" else None),
            "free": bool(e.get("is_free")), "page": f"{_site()}/events/{e['id']}"}


async def upcoming_events(request: Request, query: str = "", limit_: int = 10) -> dict:
    events = await _api(request, "/events")
    words = [w for w in query.lower().split() if w]
    if words:
        events = [e for e in events if all(w in " ".join(str(e.get(k) or "") for k in ("title", "description", "type", "location_text")).lower()
                                           + " " + str((e.get("venue") or {}).get("name") or "").lower() for w in words)]
    return {"total": len(events), "events": [_event_line(e) for e in events[:max(1, min(int(limit_), 25))]],
            "note": "Soonest first. A repeating event shows its next date."}


async def get_event(request: Request, event_id: str) -> dict:
    e = await _api(request, f"/events/{event_id}")
    if e.get("unavailable"):
        return {"id": event_id, "unavailable": "This event is no longer listed."}
    v = e.get("venue") or {}
    return {**_event_line(e), "description": e.get("description"), "organizer": (e.get("organizer") or {}).get("name"),
            "tickets": e.get("tickets"), "rsvp": e.get("rsvp_url"), "online": e.get("online_url"), "ages": e.get("age_range"),
            "venue_step_free": v.get("step_free") or "not known", "going": (e.get("rsvps") or {}).get("going")}


async def town_notices(request: Request) -> dict:
    n = await _api(request, "/notices")
    pick = lambda xs: [{"id": x["id"], "kind": x.get("kind"), "severity": x.get("severity"), "text": x.get("text"),
                        "street": x.get("street"), "until": x.get("expires"), "page": f"{_site()}/notices/{x['id']}"} for x in xs]
    return {"in_effect": pick(n.get("active") or []), "coming_up": pick(n.get("upcoming") or [])}


async def local_news(request: Request, limit_: int = 8) -> dict:
    n = await _api(request, "/news")
    return {"stories": [{"headline": s["headline"], "summary": s.get("summary"), "published": s.get("published"),
                         "outlet": (s.get("outlet") or {}).get("name"), "read_it_at": s.get("url")}
                        for s in (n.get("stories") or [])[:max(1, min(int(limit_), 20))]],
            "note": "Headlines and summaries only. The story itself is on the outlet's own site."}


async def community_groups(request: Request, query: str = "") -> dict:
    groups = await _api(request, "/groups")
    words = [w for w in query.lower().split() if w]
    if words:
        groups = [g for g in groups if all(w in f"{g.get('name')} {g.get('description')} {g.get('kind')}".lower() for w in words)]
    return {"groups": [{"name": g["name"], "what": g.get("description"), "meets": (g.get("meets") or {}).get("schedule"),
                        "joining": g.get("membership_policy"), "verified": g.get("verification"),
                        "site": g.get("website") or g.get("external_url")} for g in groups]}


_STR = {"type": "string"}
TOOLS = {
    "search_businesses": (search_businesses, "Find local businesses in Fergie by what they do, their category, whether they're open now, or what they offer.", {
        "query": {**_STR, "description": "Words to search, e.g. 'bakery', 'plumber', 'bike repair'"},
        "category": {**_STR, "description": "A category id from list_categories, e.g. 'food-drink'"},
        "open_now": {"type": "boolean", "description": "Only places open right now"},
        "offers": {"type": "array", "items": {"type": "string", "enum": sorted(AMENITIES)},
                   "description": "Only places whose listing says they offer all of these, e.g. step_free, vegan"},
        "limit": {"type": "integer", "minimum": 1, "maximum": 25}}),
    "get_business": (get_business, "Everything the directory knows about one business: hours, contact, what it offers, and where each fact came from.", {
        "business_id": {**_STR, "description": "The id from search_businesses"}}),
    "list_categories": (list_categories, "The directory's categories, with how many businesses are in each.", {}),
    "upcoming_events": (upcoming_events, "Events coming up in Fergie, soonest first, optionally matching some words.", {
        "query": {**_STR, "description": "Words to match, e.g. 'skate', 'market', 'library'"},
        "limit": {"type": "integer", "minimum": 1, "maximum": 25}}),
    "get_event": (get_event, "Details of one event: when, where, cost, organizer, how to RSVP, and whether the venue is step-free.", {
        "event_id": {**_STR, "description": "The id from upcoming_events"}}),
    "town_notices": (town_notices, "Town notices in effect now or coming up: road closures, water, outages, parking.", {}),
    "local_news": (local_news, "Recent local news headlines, each with a link to the outlet's own story.", {
        "limit": {"type": "integer", "minimum": 1, "maximum": 20}}),
    "community_groups": (community_groups, "Fergie's clubs, teams and groups: what they do, when they meet and how to join.", {
        "query": {**_STR, "description": "Words to match, e.g. 'choir', 'running'"}}),
}
REQUIRED = {"get_business": ["business_id"], "get_event": ["event_id"]}


def _tool_list() -> list[dict]:
    return [{"name": name, "title": name.replace("_", " ").capitalize(), "description": desc,
             "inputSchema": {"type": "object", "properties": props, "required": REQUIRED.get(name, []), "additionalProperties": False},
             "annotations": {"readOnlyHint": True, "destructiveHint": False, "openWorldHint": False}}
            for name, (_, desc, props) in TOOLS.items()]


# ---- JSON-RPC ------------------------------------------------------------

def _result(id_, result) -> dict:
    return {"jsonrpc": "2.0", "id": id_, "result": result}


def _error(id_, code: int, message: str) -> dict:
    return {"jsonrpc": "2.0", "id": id_, "error": {"code": code, "message": message}}


async def _handle(request: Request, msg: dict) -> dict | None:
    if not isinstance(msg, dict) or msg.get("jsonrpc") != "2.0" or not isinstance(msg.get("method"), str):
        return _error(msg.get("id") if isinstance(msg, dict) else None, -32600, "Invalid request")
    id_, method, params = msg.get("id"), msg["method"], msg.get("params") or {}
    if "id" not in msg:  # a notification, such as notifications/initialized: nothing to answer
        return None
    if method == "initialize":
        asked = params.get("protocolVersion")
        return _result(id_, {"protocolVersion": asked if asked in PROTOCOL_VERSIONS else PROTOCOL_VERSIONS[0],
                             "capabilities": {"tools": {"listChanged": False}}, "serverInfo": SERVER, "instructions": INSTRUCTIONS})
    if method == "ping":
        return _result(id_, {})
    if method == "tools/list":
        return _result(id_, {"tools": _tool_list()})
    if method == "tools/call":
        name, args = params.get("name"), params.get("arguments") or {}
        if name not in TOOLS:
            return _error(id_, -32602, f"Unknown tool: {name}")
        fn, _, props = TOOLS[name]
        if not isinstance(args, dict) or set(args) - set(props) or any(k not in args for k in REQUIRED.get(name, [])):
            return _error(id_, -32602, f"Arguments for {name} must be: {', '.join(props) or 'none'}")
        kwargs = {("limit_" if k == "limit" else k): v for k, v in args.items()}
        try:
            data = await fn(request, **kwargs)
            return _result(id_, {"content": [{"type": "text", "text": json.dumps(data, ensure_ascii=False)}],
                                 "structuredContent": data, "isError": False})
        except (ToolError, ValueError, TypeError) as e:
            return _result(id_, {"content": [{"type": "text", "text": str(e)}], "isError": True})
    return _error(id_, -32601, f"Method not found: {method}")


@router.post("/mcp")
async def mcp(request: Request):
    """MCP over Streamable HTTP. Stateless: no session, no account, no cookies."""
    limit(request, "mcp", 300, 3600)
    try:
        body = await request.json()
    except ValueError:
        return JSONResponse(_error(None, -32700, "Parse error"), status_code=400)
    if isinstance(body, list):  # a batch, from older clients
        answers = [a for a in [await _handle(request, m) for m in body] if a is not None]
        return JSONResponse(answers) if answers else Response(status_code=202)
    answer = await _handle(request, body)
    return JSONResponse(answer) if answer is not None else Response(status_code=202)


@router.get("/mcp")
async def mcp_get():
    """This server doesn't push messages, so there's no event stream to open."""
    return Response(status_code=405, headers={"Allow": "POST"})
