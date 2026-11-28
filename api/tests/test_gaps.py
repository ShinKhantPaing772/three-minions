def test_gaps_found_and_small_signals_hidden(client):
    r = client.get("/api/v1/insights/gaps").json()
    labels = {g["label"].lower() for g in r["gaps"]}
    assert {"swimming lessons", "bike repair", "dog groomer", "ev charger"} <= labels
    assert not any("falconry" in g["label"].lower() or "piano" in g["label"].lower() for g in r["gaps"])
    assert r["hidden_small_signals"] >= 3
    assert all(g["visitors"] >= r["min_visitors"] for g in r["gaps"])


def test_gaps_never_expose_visitor_ids(client):
    assert "v_" not in str(client.get("/api/v1/insights/gaps").json())
