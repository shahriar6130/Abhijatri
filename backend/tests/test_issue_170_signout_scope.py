"""#170: the normal sign-out ends this device only; "sign out on all devices" is a separate, named action."""

import pytest
import test_auth as support
from fastapi.testclient import TestClient

from app.auth.gotrue import GoTrueClient

auth_env = support.auth_env
fake = support.fake
redis_fake = support.redis_fake
client = support.client
_reset_limiter = support._reset_limiter  # noqa: SLF001


@pytest.mark.integration
def test_sign_out_ends_only_this_device_by_default(client: TestClient, fake: support.FakeGoTrue) -> None:
    support._login(client, fake)  # noqa: SLF001
    response = client.post("/api/v1/auth/logout", headers=support._csrf(client))  # noqa: SLF001
    assert response.status_code == 204
    assert fake.sign_out_scopes == ["local"]


@pytest.mark.integration
def test_sign_out_on_all_devices_ends_every_session(client: TestClient, fake: support.FakeGoTrue) -> None:
    support._login(client, fake)  # noqa: SLF001
    response = client.post("/api/v1/auth/logout", params={"scope": "global"}, headers=support._csrf(client))  # noqa: SLF001
    assert response.status_code == 204
    assert fake.sign_out_scopes == ["global"]


@pytest.mark.integration
def test_an_unknown_scope_is_refused(client: TestClient, fake: support.FakeGoTrue) -> None:
    support._login(client, fake)  # noqa: SLF001
    response = client.post("/api/v1/auth/logout", params={"scope": "others"}, headers=support._csrf(client))  # noqa: SLF001
    assert response.status_code == 422
    assert fake.sign_out_scopes == []


def test_the_identity_service_is_called_with_the_chosen_scope(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[dict[str, str]] = []
    gotrue = GoTrueClient.__new__(GoTrueClient)
    monkeypatch.setattr(gotrue, "_call", lambda method, path, params=None, **_: calls.append({"path": path, **(params or {})}), raising=False)
    gotrue.sign_out("token")
    gotrue.sign_out("token", scope="local")
    assert calls == [{"path": "/logout", "scope": "global"}, {"path": "/logout", "scope": "local"}], "other callers (account deletion) stay global"
