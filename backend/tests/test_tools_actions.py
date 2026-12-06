"""propose_action 的形状校验（不做权限/溯源，那在 runtime）。"""

from app.agent.tools_actions import propose_action


def test_open_entity_ok():
    result = propose_action(
        {
            "type": "openEntity",
            "label": "打开客户",
            "target": {"entityType": "customer", "entityId": "c-12"},
        }
    )
    assert result.ok
    assert result.actions[0]["requiresConfirm"] is False
    assert result.actions[0]["target"] == {"entityType": "customer", "entityId": "c-12"}


def test_open_entity_requires_target():
    result = propose_action({"type": "openEntity"})
    assert not result.ok
    assert "target" in result.error


def test_start_quote_requires_customer_target():
    result = propose_action(
        {
            "type": "startQuote",
            "target": {"entityType": "supplier", "entityId": "s-1"},
        }
    )
    assert not result.ok
    assert "客户" in result.error


def test_focus_copilot_rejects_payload():
    result = propose_action({"type": "focusCopilot", "payload": {"a": 1}})
    assert not result.ok
    assert "payload" in result.error


def test_preview_patch_rejects_unknown_keys():
    result = propose_action(
        {"type": "previewPatch", "payload": {"workspace": {"x": 1}}}
    )
    assert not result.ok
    assert "不允许" in result.error


def test_order_draft_requires_ids():
    result = propose_action(
        {"type": "createOrderDraft", "payload": {"productId": "p-1"}}
    )
    assert not result.ok
    assert "customerId" in result.error


def test_order_draft_normalizes_optional_fields_to_null():
    result = propose_action(
        {
            "type": "createOrderDraft",
            "payload": {"productId": "p-1", "customerId": "c-1"},
        }
    )
    assert result.ok
    payload = result.actions[0]["payload"]
    assert payload["quantity"] is None
    assert payload["unitPrice"] is None
    assert payload["deliveryDate"] is None
    assert payload["terms"] is None
    assert result.actions[0]["requiresConfirm"] is True


def test_order_draft_rejects_relative_date():
    result = propose_action(
        {
            "type": "createOrderDraft",
            "payload": {
                "productId": "p-1",
                "customerId": "c-1",
                "deliveryDate": "12月20日",
            },
        }
    )
    assert not result.ok
    assert "YYYY-MM-DD" in result.error


def test_unknown_action_type_is_rejected():
    result = propose_action({"type": "runShell", "label": "x"})
    assert not result.ok
    assert "type" in result.error


def test_entity_id_charset_is_enforced():
    result = propose_action(
        {
            "type": "openEntity",
            "target": {"entityType": "customer", "entityId": "https://evil.example"},
        }
    )
    assert not result.ok
    assert "entityId" in result.error


def test_create_customer_requires_name():
    result = propose_action({"type": "createCustomer", "payload": {"country": "DE"}})
    assert not result.ok
    assert "name" in result.error


def test_update_customer_requires_id():
    result = propose_action(
        {"type": "updateCustomer", "payload": {"note": "已回信"}}
    )
    assert not result.ok
    assert "customerId" in result.error


def test_update_customer_accepts_stage_patch():
    result = propose_action(
        {
            "type": "updateCustomer",
            "payload": {"customerId": "c-1", "stage": "contacted", "note": "已回信"},
        }
    )
    assert result.ok
    assert result.actions[0]["payload"]["stage"] == "contacted"
    assert result.actions[0]["requiresConfirm"] is True


def test_add_checklist_item_requires_title():
    result = propose_action(
        {"type": "addChecklistItem", "payload": {"productId": "p-1"}}
    )
    assert not result.ok
    assert "title" in result.error


def test_copy_draft_caps_text():
    result = propose_action({"type": "copyDraft", "payload": {"text": "hello"}})
    assert result.ok
    assert result.actions[0]["payload"]["text"] == "hello"


def test_update_order_draft_rejects_relative_date():
    result = propose_action(
        {
            "type": "updateOrderDraft",
            "payload": {"orderId": "d-1", "deliveryDate": "12月20日"},
        }
    )
    assert not result.ok
    assert "YYYY-MM-DD" in result.error
