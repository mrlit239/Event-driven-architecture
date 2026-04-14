from __future__ import annotations

import asyncio
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Awaitable, Callable
from uuid import uuid4


Handler = Callable[["Event"], Awaitable[None]]


def now_label() -> str:
    return datetime.now().strftime("%H:%M:%S.%f")[:-3]


@dataclass(frozen=True)
class Event:
    name: str
    key: str
    payload: dict[str, Any]
    correlation_id: str = ""
    causation_id: str | None = None
    event_id: str = field(default_factory=lambda: uuid4().hex[:8])
    occurred_at: str = field(default_factory=lambda: datetime.utcnow().isoformat(timespec="seconds") + "Z")

    def follow_up(self, name: str, payload: dict[str, Any], key: str | None = None) -> "Event":
        return Event(
            name=name,
            key=key or self.key,
            payload=payload,
            correlation_id=self.correlation_id or self.event_id,
            causation_id=self.event_id,
        )


@dataclass
class Delivery:
    event: Event
    handler_name: str
    handler: Handler
    attempt: int = 1


@dataclass
class DeadLetter:
    event_name: str
    handler_name: str
    key: str
    reason: str
    attempts: int


class EventBus:
    def __init__(self, max_retries: int = 3, retry_delay: float = 0.45) -> None:
        self._subscribers: dict[str, list[tuple[str, Handler]]] = defaultdict(list)
        self._queue: asyncio.Queue[Delivery] = asyncio.Queue()
        self._workers: list[asyncio.Task[None]] = []
        self._max_retries = max_retries
        self._retry_delay = retry_delay
        self.dead_letters: list[DeadLetter] = []
        self.history: list[str] = []

    def subscribe(self, event_name: str, handler_name: str, handler: Handler) -> None:
        self._subscribers[event_name].append((handler_name, handler))

    async def start(self, workers: int = 4) -> None:
        if self._workers:
            return
        for index in range(workers):
            self._workers.append(asyncio.create_task(self._worker(index + 1)))

    async def stop(self) -> None:
        for worker in self._workers:
            worker.cancel()
        if self._workers:
            await asyncio.gather(*self._workers, return_exceptions=True)
        self._workers.clear()

    async def publish(self, event: Event) -> None:
        self._log(
            f"PUBLISH  {event.name:<20} key={event.key:<10} event_id={event.event_id} corr={event.correlation_id or event.event_id}"
        )
        for handler_name, handler in self._subscribers.get(event.name, []):
            await self._queue.put(Delivery(event=event, handler_name=handler_name, handler=handler))

    async def drain(self) -> None:
        await self._queue.join()

    async def _worker(self, worker_number: int) -> None:
        try:
            while True:
                delivery = await self._queue.get()
                prefix = f"WORKER-{worker_number}"
                self._log(
                    f"{prefix}  {delivery.handler_name:<18} <- {delivery.event.name:<20} "
                    f"key={delivery.event.key:<10} attempt={delivery.attempt}"
                )
                try:
                    await delivery.handler(delivery.event)
                except Exception as exc:
                    if delivery.attempt < self._max_retries:
                        next_attempt = delivery.attempt + 1
                        self._log(
                            f"RETRY    {delivery.handler_name:<18} <- {delivery.event.name:<20} "
                            f"key={delivery.event.key:<10} in {self._retry_delay:.2f}s because {exc}"
                        )
                        await asyncio.sleep(self._retry_delay)
                        await self._queue.put(
                            Delivery(
                                event=delivery.event,
                                handler_name=delivery.handler_name,
                                handler=delivery.handler,
                                attempt=next_attempt,
                            )
                        )
                    else:
                        dead_letter = DeadLetter(
                            event_name=delivery.event.name,
                            handler_name=delivery.handler_name,
                            key=delivery.event.key,
                            reason=str(exc),
                            attempts=delivery.attempt,
                        )
                        self.dead_letters.append(dead_letter)
                        self._log(
                            f"DLQ      {delivery.handler_name:<18} <- {delivery.event.name:<20} "
                            f"key={delivery.event.key:<10} reason={exc}"
                        )
                finally:
                    self._queue.task_done()
        except asyncio.CancelledError:
            return

    def _log(self, message: str) -> None:
        line = f"[{now_label()}] {message}"
        self.history.append(line)
        print(line)


class OrderProjection:
    def __init__(self) -> None:
        self.records: dict[str, dict[str, Any]] = {}

    async def on_order_created(self, event: Event) -> None:
        self.records[event.key] = {
            "customer": event.payload["customer"],
            "status": "CREATED",
            "timeline": ["OrderCreated"],
        }

    async def on_payment_authorized(self, event: Event) -> None:
        self._append(event.key, "PAID", "PaymentAuthorized")

    async def on_inventory_reserved(self, event: Event) -> None:
        self._append(event.key, "RESERVED", "InventoryReserved")

    async def on_inventory_rejected(self, event: Event) -> None:
        self._append(event.key, "REJECTED", "InventoryRejected")

    async def on_shipment_created(self, event: Event) -> None:
        self._append(event.key, "SHIPPED", "ShipmentCreated")

    async def on_order_cancelled(self, event: Event) -> None:
        self._append(event.key, "CANCELLED", "OrderCancelled")

    def _append(self, order_id: str, status: str, timeline_entry: str) -> None:
        record = self.records.setdefault(order_id, {"customer": "unknown", "status": "UNKNOWN", "timeline": []})
        record["status"] = status
        record["timeline"].append(timeline_entry)

    def print_summary(self) -> None:
        print("\nFINAL ORDER STATUS")
        print("-" * 88)
        print(f"{'ORDER':<12}{'CUSTOMER':<14}{'STATUS':<12}TIMELINE")
        print("-" * 88)
        for order_id, record in sorted(self.records.items()):
            timeline = " -> ".join(record["timeline"])
            print(f"{order_id:<12}{record['customer']:<14}{record['status']:<12}{timeline}")


class OrderService:
    def __init__(self, bus: EventBus) -> None:
        self.bus = bus

    async def create_order(self, order_id: str, customer: str, items: list[dict[str, Any]], total: float) -> None:
        event = Event(
            name="OrderCreated",
            key=order_id,
            payload={
                "order_id": order_id,
                "customer": customer,
                "items": items,
                "total": total,
            },
        )
        await self.bus.publish(event)


class PaymentService:
    def __init__(self, bus: EventBus) -> None:
        self.bus = bus
        self.failed_once: set[str] = set()
        self.completed_orders: set[str] = set()

    async def on_order_created(self, event: Event) -> None:
        order_id = event.key
        if order_id in self.completed_orders:
            print(f"[{now_label()}] PaymentService ignored duplicate work for {order_id}")
            return

        await asyncio.sleep(0.20)
        if order_id not in self.failed_once:
            self.failed_once.add(order_id)
            raise RuntimeError("temporary payment gateway timeout")

        self.completed_orders.add(order_id)
        payment_event = event.follow_up(
            "PaymentAuthorized",
            {
                "order_id": order_id,
                "customer": event.payload["customer"],
                "items": event.payload["items"],
                "total": event.payload["total"],
                "payment_id": f"pay-{order_id.lower()}",
            },
        )
        await self.bus.publish(payment_event)


class InventoryService:
    def __init__(self, bus: EventBus) -> None:
        self.bus = bus
        self.stock = {
            "BOOK-EDA": 5,
            "BOOK-KAFKA": 1,
            "COURSE-ASYNC": 8,
        }
        self.processed_orders: set[str] = set()

    async def on_payment_authorized(self, event: Event) -> None:
        order_id = event.key
        if order_id in self.processed_orders:
            print(f"[{now_label()}] InventoryService ignored duplicate work for {order_id}")
            return

        self.processed_orders.add(order_id)
        await asyncio.sleep(0.18)

        missing: list[str] = []
        for item in event.payload["items"]:
            if self.stock.get(item["sku"], 0) < item["qty"]:
                missing.append(f"{item['sku']} (need {item['qty']}, have {self.stock.get(item['sku'], 0)})")

        if missing:
            rejected = event.follow_up(
                "InventoryRejected",
                {
                    "order_id": order_id,
                    "customer": event.payload["customer"],
                    "reason": "Insufficient stock",
                    "missing": missing,
                },
            )
            cancelled = event.follow_up(
                "OrderCancelled",
                {
                    "order_id": order_id,
                    "customer": event.payload["customer"],
                    "reason": "Cancelled because inventory is unavailable",
                    "missing": missing,
                },
            )
            await self.bus.publish(rejected)
            await self.bus.publish(cancelled)
            return

        for item in event.payload["items"]:
            self.stock[item["sku"]] -= item["qty"]

        reserved = event.follow_up(
            "InventoryReserved",
            {
                "order_id": order_id,
                "customer": event.payload["customer"],
                "items": event.payload["items"],
                "remaining_stock": dict(self.stock),
            },
        )
        await self.bus.publish(reserved)


class ShippingService:
    def __init__(self, bus: EventBus) -> None:
        self.bus = bus
        self.shipments_by_order: set[str] = set()

    async def on_inventory_reserved(self, event: Event) -> None:
        order_id = event.key
        if order_id in self.shipments_by_order:
            print(f"[{now_label()}] ShippingService ignored duplicate work for {order_id}")
            return

        self.shipments_by_order.add(order_id)
        await asyncio.sleep(0.16)
        shipment = event.follow_up(
            "ShipmentCreated",
            {
                "order_id": order_id,
                "customer": event.payload["customer"],
                "tracking_id": f"TRACK-{order_id[-4:]}",
                "eta": "2 days",
            },
        )
        await self.bus.publish(shipment)


class NotificationService:
    async def on_shipment_created(self, event: Event) -> None:
        await asyncio.sleep(0.05)
        print(
            f"[{now_label()}] NotificationService sent shipment email to {event.payload['customer']} "
            f"with tracking {event.payload['tracking_id']}"
        )

    async def on_order_cancelled(self, event: Event) -> None:
        await asyncio.sleep(0.05)
        print(
            f"[{now_label()}] NotificationService sent cancellation email to {event.payload['customer']} "
            f"because {event.payload['reason']}"
        )


# --- slide-snippet:start
def register_handlers(
    bus: EventBus,
    payment: PaymentService,
    inventory: InventoryService,
    shipping: ShippingService,
    projection: OrderProjection,
    notifications: NotificationService,
) -> None:
    bus.subscribe("OrderCreated", "PaymentService", payment.on_order_created)
    bus.subscribe("OrderCreated", "OrderProjection", projection.on_order_created)
    bus.subscribe("PaymentAuthorized", "InventoryService", inventory.on_payment_authorized)
    bus.subscribe("PaymentAuthorized", "OrderProjection", projection.on_payment_authorized)
    bus.subscribe("InventoryRejected", "OrderProjection", projection.on_inventory_rejected)
    bus.subscribe("InventoryReserved", "ShippingService", shipping.on_inventory_reserved)
    bus.subscribe("InventoryReserved", "OrderProjection", projection.on_inventory_reserved)
    bus.subscribe("ShipmentCreated", "NotificationService", notifications.on_shipment_created)
    bus.subscribe("ShipmentCreated", "OrderProjection", projection.on_shipment_created)
    bus.subscribe("OrderCancelled", "NotificationService", notifications.on_order_cancelled)
    bus.subscribe("OrderCancelled", "OrderProjection", projection.on_order_cancelled)
# --- slide-snippet:end


def print_stock_snapshot(stock: dict[str, int]) -> None:
    print("\nSTOCK SNAPSHOT")
    print("-" * 40)
    for sku, remaining in sorted(stock.items()):
        print(f"{sku:<16}{remaining}")


def print_dead_letters(dead_letters: list[DeadLetter]) -> None:
    print("\nDEAD LETTERS")
    print("-" * 88)
    if not dead_letters:
        print("No dead letters. All transient failures were recovered by retry.")
        return
    print(f"{'EVENT':<22}{'HANDLER':<20}{'KEY':<12}{'ATTEMPTS':<10}REASON")
    for letter in dead_letters:
        print(
            f"{letter.event_name:<22}{letter.handler_name:<20}{letter.key:<12}{letter.attempts:<10}{letter.reason}"
        )


async def main() -> None:
    bus = EventBus(max_retries=3, retry_delay=0.50)
    projection = OrderProjection()
    payment = PaymentService(bus)
    inventory = InventoryService(bus)
    shipping = ShippingService(bus)
    notifications = NotificationService()
    order_service = OrderService(bus)

    register_handlers(bus, payment, inventory, shipping, projection, notifications)

    await bus.start(workers=4)

    await order_service.create_order(
        order_id="ORD-1001",
        customer="Lan",
        items=[
            {"sku": "BOOK-EDA", "qty": 1},
            {"sku": "BOOK-KAFKA", "qty": 1},
        ],
        total=149.0,
    )
    await order_service.create_order(
        order_id="ORD-1002",
        customer="Minh",
        items=[
            {"sku": "BOOK-KAFKA", "qty": 1},
            {"sku": "COURSE-ASYNC", "qty": 1},
        ],
        total=239.0,
    )

    await bus.drain()
    await bus.stop()

    projection.print_summary()
    print_stock_snapshot(inventory.stock)
    print_dead_letters(bus.dead_letters)


if __name__ == "__main__":
    asyncio.run(main())
