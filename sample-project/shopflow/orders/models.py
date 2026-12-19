from dataclasses import dataclass, field


@dataclass
class Order:
    id: int
    user_id: int
    items: list = field(default_factory=list)
    status: str = "new"
