"""阿里云 decision model 两段式语音理解：先任务分类，再按任务做枚举槽位抽取。

- 所有槽位都是 choice 题，候选 criteria 来自前端传入的数据库枚举（楼宇/设施），
  模型只能从 criteria 的 key 里选，保证落库数据一定是数据库里存在的值。
- 依赖 dashscope SDK（dashscope.Client().decision.create），环境变量：
  DASHSCOPE_API_KEY / DASHSCOPE_WORKSPACE_ID / DASHSCOPE_REGION
"""
import os

MODEL = "decision-model"

TASK_CRITERIA = {
    "report_ticket": "报告校园无障碍设施故障并希望报修，例如说某个楼的无障碍卫生间、电梯、坡道坏了/不能用",
    "escort_request": "寻找志愿者陪同出行，例如需要有人陪着/带路去某个地方",
    "plan_route": "询问从某地到某地的无障碍路线怎么走，例如「从宿舍到图书馆怎么走」",
    "query_progress": "查询自己之前提交的报修工单的处理进度",
    "other": "与以上服务无关或意图不明确",
}

_client = None


def _load_env():
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env")
    if not os.path.exists(path):
        return
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip())


def get_client():
    global _client
    if _client is None:
        _load_env()
        if not os.environ.get("DASHSCOPE_API_KEY"):
            raise RuntimeError("DASHSCOPE_API_KEY 未配置")
        import dashscope

        _client = dashscope.Client(
            api_key=os.environ["DASHSCOPE_API_KEY"],
            workspace=os.environ.get("DASHSCOPE_WORKSPACE_ID") or None,
            region=os.environ.get("DASHSCOPE_REGION") or None,
        )
    return _client


def _classify(client, text):
    res = client.decision.create(
        model=MODEL,
        state=text,
        questions={
            "task": {
                "type": "choice",
                "instructions": "判断用户这句话属于哪类校园无障碍服务请求",
                "criteria": TASK_CRITERIA,
            }
        },
        timeout=10,
    )
    return res.answers["task"]


def _slot_questions(task, buildings, facilities):
    b_crit = {b["id"]: b.get("desc") or b["name"] for b in buildings}
    b_crit["none"] = "未提及楼宇，或提到的楼宇不在上述列表中"
    f_crit = {f["id"]: f.get("desc") or f["name"] for f in facilities}
    f_crit["none"] = "未提及具体设施，或无法从上述列表中确定唯一一个"

    def q_building(instr):
        return {"type": "choice", "instructions": instr, "criteria": b_crit}

    if task == "report_ticket":
        return {
            "location": q_building("用户提到的故障发生楼宇；未提及或不在列表中时选 none"),
            "facility": {
                "type": "choice",
                "instructions": "用户提到出故障的具体设施，从列表中选出最匹配的一个；未提及或无法唯一确定时选 none",
                "criteria": f_crit,
            },
        }
    return {
        "from": q_building("陪行/路线的出发地（用户当前位置）；未提及选 none"),
        "to": q_building("陪行/路线的目的地；未提及选 none"),
    }


def decide(body):
    """body: {text, buildings: [{id,name,desc}], facilities: [{id,name}]}"""
    text = (body.get("text") or "").strip()
    if not text:
        return {"ok": False, "error": "empty text"}
    try:
        client = get_client()
        buildings = body.get("buildings") or []
        facilities = body.get("facilities") or []
        task_ans = _classify(client, text)
        fields = {}
        conf = {"task": round(task_ans.confidence, 3)}
        if task_ans.choice in ("report_ticket", "escort_request", "plan_route"):
            res = client.decision.create(
                model=MODEL,
                state=text,
                questions=_slot_questions(task_ans.choice, buildings, facilities),
                timeout=10,
            )
            for k, v in res.answers.items():
                fields[k] = v.choice
                conf[k] = round(v.confidence, 3)
        return {"ok": True, "task": task_ans.choice, "fields": fields, "confidence": conf}
    except Exception as e:  # noqa: BLE001
        return {"ok": False, "error": str(e)}
