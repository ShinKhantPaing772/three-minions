def test_gaps_found_and_small_signals_hidden(client):
    r = client.get("/api/v1/insights/gaps").json()
    labels = {g["label"].lower() for g in r["gaps"]}
    assert {"swimming lessons", "bike repair", "dog groomer", "ev charger"} <= labels
    assert not any("falconry" in g["label"].lower() or "piano" in g["label"].lower() for g in r["gaps"])
    assert r["hidden_small_signals"] >= 3
    assert all(g["visitors"] >= r["min_visitors"] for g in r["gaps"])


def test_gaps_never_expose_visitor_ids(client):
    assert "v_" not in str(client.get("/api/v1/insights/gaps").json())


def test_being_welcome_somewhere_is_not_a_related_service(client):
    gaps = {g["key"]: g for g in client.get("/api/v1/insights/gaps").json()["gaps"]}
    related = {b["name"] for b in gaps["dog groomer"]["closest_businesses"]}
    assert "Bannock Brewing Co." not in related  # dogs welcome on its patio
    assert "Sauder Kennels" in related
