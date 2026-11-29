"""Nobody reacts to their own board post, as for replies, shoutouts and owners' updates."""
from tests.conftest import token

OWN = "post_019"  # an approved post by the demo resident


def test_no_reacting_to_your_own_post(client):
    h = token(client, "resident")
    assert client.post(f"/api/v1/board/{OWN}/reactions/thanks", headers=h).status_code == 403
    # The page is told it's theirs, so it shows the totals without buttons.
    assert client.get(f"/api/v1/board/{OWN}/reactions/mine", headers=h).json()["own"] is True


def test_other_people_still_can(client):
    h = token(client, "owner")
    assert client.get(f"/api/v1/board/{OWN}/reactions/mine", headers=h).json()["own"] is False
    start = client.get(f"/api/v1/board/{OWN}").json()["reaction_counts"].get("thanks", 0)
    assert client.post(f"/api/v1/board/{OWN}/reactions/thanks", headers=h).json()["thanks"] == start + 1
    assert client.delete(f"/api/v1/board/{OWN}/reactions/thanks", headers=h).json().get("thanks", 0) == start
