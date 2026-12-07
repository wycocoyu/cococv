"""Concise guidance for user-visible tool interactions."""


VISIBLE_ACTION_NARRATION_GUIDANCE = """需要工具时直接调用，不要在调用前表演式旁白。
不要输出内部思维链、自我辩论或机械式步骤播报。"""


def apply_visible_action_narration_guidance(system_prompt: str) -> str:
    return f"{system_prompt.rstrip()}\n\n{VISIBLE_ACTION_NARRATION_GUIDANCE}"
