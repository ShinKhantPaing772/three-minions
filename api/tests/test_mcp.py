"""Fergie's MCP server: the protocol handshake, read-only tools, and only what the public can see."""
import json


def rpc(client, method, params=None, id_=1):
    res = client.post("/mcp", json={"jsonrpc": "2.0", "id": id_, "method": method, "params": params or {}})
    assert res.status_code == 200, res.text
    return res.json()


def call(client, name, **arguments):
    return rpc(client, "tools/call", {"name": name, "arguments": arguments})["result"]


def test_handshake_and_tool_list(client):
    init = rpc(client, "initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "test", "version": "1"}})
    assert init["result"]["protocolVersion"] == "2025-06-18"
    assert init["result"]["capabilities"] == {"tools": {"listChanged": False}}
    # An unknown version gets the newest one we speak.
    assert rpc(client, "initialize", {"protocolVersion": "1999-01-01"})["result"]["protocolVersion"] == "2025-06-18"
    # Notifications get no answer.
    assert client.post("/mcp", json={"jsonrpc": "2.0", "method": "notifications/initialized"}).status_code == 202
    tools = rpc(client, "tools/list")["result"]["tools"]
    assert {t["name"] for t in tools} >= {"search_businesses", "get_business", "upcoming_events", "town_notices"}
    # Every tool only reads.
    assert all(t["annotations"]["readOnlyHint"] and not t["annotations"]["destructiveHint"] for t in tools)


def test_search_and_read_a_business(client):
    found = call(client, "search_businesses", query="bakery")
    assert not found["isError"] and any(b["id"] == "bannock-bakehouse" for b in found["structuredContent"]["businesses"])
    b = call(client, "get_business", business_id="bannock-bakehouse")["structuredContent"]
    assert b["name"] == "Bannock Bakehouse" and b["page"].endswith("/businesses/bannock-bakehouse")
    assert "Tue 07:00-17:00" in b["hours"] and b["sources"]["hours"]
    # The text block carries the same answer, for clients that only read text.
    assert json.loads(call(client, "get_business", business_id="bannock-bakehouse")["content"][0]["text"])["name"] == "Bannock Bakehouse"


def test_unknown_hours_stay_unknown(client):
    unknown = next(b for b in client.get("/api/v1/businesses?limit=100").json()["items"] if not b.get("hours") and b["status"] != "closed")
    assert call(client, "get_business", business_id=unknown["id"])["structuredContent"]["hours"] == "Hours not known"


def test_filters_match_the_directory(client):
    tool = call(client, "search_businesses", offers=["step_free"], limit=25)["structuredContent"]
    site = client.get("/api/v1/businesses?amenity=step_free&limit=25").json()
    assert tool["total"] == site["total"] and [b["id"] for b in tool["businesses"]] == [b["id"] for b in site["items"]]


def test_events_notices_news_and_groups(client):
    events = call(client, "upcoming_events", limit=3)["structuredContent"]["events"]
    assert events and all(e["page"].startswith("http") for e in events)
    detail = call(client, "get_event", event_id="evt_002")["structuredContent"]
    assert detail["venue_step_free"] == "limited"
    assert "in_effect" in call(client, "town_notices")["structuredContent"]
    assert all(s["read_it_at"] for s in call(client, "local_news", limit=3)["structuredContent"]["stories"])
    assert call(client, "community_groups")["structuredContent"]["groups"]


def test_nothing_private_comes_out(client):
    text = json.dumps([call(client, "get_business", business_id="thistle-and-thorn"), call(client, "upcoming_events", limit=25),
                       call(client, "community_groups"), call(client, "town_notices")])
    for private in ("user_id", "owner_user_id", "email", "edited_by", "visitor_id"):
        assert private not in text


def test_mistakes_are_explained(client):
    assert call(client, "get_business", business_id="no-such-place")["isError"] is True
    assert rpc(client, "tools/call", {"name": "delete_everything", "arguments": {}})["error"]["code"] == -32602
    assert rpc(client, "tools/call", {"name": "get_business", "arguments": {"business_id": "x", "admin": True}})["error"]["code"] == -32602
    assert rpc(client, "no/such/method")["error"]["code"] == -32601
    assert client.post("/mcp", content="not json", headers={"Content-Type": "application/json"}).status_code == 400
    assert client.get("/mcp").status_code == 405
