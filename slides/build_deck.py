from __future__ import annotations

from datetime import datetime
from pathlib import Path
from typing import Iterable

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_AUTO_SHAPE_TYPE, MSO_CONNECTOR_TYPE
from pptx.enum.text import PP_ALIGN
from pptx.oxml import parse_xml
from pptx.oxml.ns import nsdecls
from pptx.util import Inches, Pt


OUTPUT = Path(__file__).with_name("event-driven-architecture.pptx")
FALLBACK_OUTPUT = Path(__file__).with_name("event-driven-architecture-styled-vi.pptx")

TITLE_FONT = "Aptos Display"
BODY_FONT = "Aptos"

DEEP = RGBColor(8, 17, 31)
NAVY = RGBColor(19, 38, 71)
TEAL = RGBColor(15, 159, 151)
SKY = RGBColor(44, 125, 250)
ORANGE = RGBColor(249, 115, 22)
AMBER = RGBColor(245, 158, 11)
WHITE = RGBColor(255, 255, 255)
INK = RGBColor(15, 23, 42)
SLATE = RGBColor(71, 85, 105)
PANEL = RGBColor(255, 255, 255)

THEMES = [
    {
        "bg": RGBColor(247, 250, 252),
        "band": NAVY,
        "accent": TEAL,
        "soft1": RGBColor(204, 251, 241),
        "soft2": RGBColor(219, 234, 254),
        "ink": INK,
    },
    {
        "bg": RGBColor(255, 251, 235),
        "band": NAVY,
        "accent": ORANGE,
        "soft1": RGBColor(255, 237, 213),
        "soft2": RGBColor(254, 215, 170),
        "ink": INK,
    },
    {
        "bg": RGBColor(248, 250, 252),
        "band": NAVY,
        "accent": SKY,
        "soft1": RGBColor(239, 246, 255),
        "soft2": RGBColor(191, 219, 254),
        "ink": INK,
    },
]


def build_presentation() -> Presentation:
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)

    add_cover_slide(
        prs,
        "Event-Driven Architecture cho bài toán Flash Sale",
        "Từ lý thuyết đến demo: vì sao kiến trúc này giúp hệ thống nhận tải tốt hơn, xử lý dần phía sau và dễ quan sát hơn",
    )

    add_bullet_slide(
        prs,
        "Hôm nay tôi sẽ đi theo mạch này",
        [
            "Bài toán flash sale khó ở chỗ nào",
            "Event-driven architecture là gì",
            "Các thành phần cơ bản: event, nơi phát tin, Kafka, nơi nhận tin",
            "Khác gì với cách gọi đồng bộ nối tiếp",
            "Liên hệ trực tiếp với demo của nhóm",
        ],
        eyebrow="LỘ TRÌNH",
    )

    add_two_column_slide(
        prs,
        "Mở đầu: vì sao flash sale khó",
        "Nếu mọi service gọi nhau nối tiếp",
        [
            "Một request mua hàng phải chờ qua nhiều bước như giữ hàng, thanh toán, gửi thông báo và ghi nhận số liệu.",
            "Chỉ cần một service chậm là toàn bộ request của người dùng cũng chậm theo.",
            "Khi traffic tăng đột biến trong vài giây, độ trễ và timeout rất dễ lan theo cả chuỗi.",
        ],
        "Điều nhóm muốn giải quyết",
        [
            "Nhận đơn nhanh hơn mà không bắt người dùng chờ toàn bộ nghiệp vụ hoàn tất.",
            "Cho từng phần như tồn kho, thanh toán, thông báo xử lý độc lập ở phía sau.",
            "Nhìn rõ được luồng xử lý khi hệ thống đang chịu tải.",
        ],
        eyebrow="MỞ ĐẦU",
    )

    add_two_column_slide(
        prs,
        "Event-driven architecture là gì",
        "Hiểu ngắn gọn",
        [
            "Đây là cách thiết kế mà ở đó các phần của hệ thống giao tiếp với nhau bằng event.",
            "Event là một việc đã xảy ra, ví dụ: đơn hàng đã được tạo, tồn kho đã được giữ, thanh toán đã thành công.",
            "Sau khi event được phát đi, những service quan tâm sẽ tự xử lý phần việc của mình.",
        ],
        "Điều quan trọng",
        [
            "Nơi phát event không cần biết cụ thể ai sẽ xử lý tiếp.",
            "Nơi nhận event không cần nằm trong cùng một request HTTP với nơi phát.",
            "Nhờ vậy các phần nghiệp vụ tách rời nhau hơn và linh hoạt hơn.",
        ],
        eyebrow="KHÁI NIỆM",
    )

    add_architecture_slide(prs)

    add_table_slide(
        prs,
        "So sánh nhanh với cách gọi đồng bộ",
        ["Khía cạnh", "Gọi đồng bộ nối tiếp", "Event-driven"],
        [
            ["Người dùng chờ ở đâu", "Chờ cho cả chuỗi xử lý xong", "Chỉ chờ đến khi hệ thống nhận đơn ban đầu"],
            ["Khi tải tăng mạnh", "Dễ biến thành timeout phía HTTP", "Dễ biến thành backlog nội bộ trên Kafka"],
            ["Mức phụ thuộc", "Các service biết và gọi trực tiếp nhau", "Các service chỉ phản ứng theo event"],
            ["Khả năng quan sát", "Thấy một request chain", "Thấy cả dòng event, backlog, lag"],
        ],
        eyebrow="SO SÁNH",
    )

    add_flow_slide(prs)

    add_two_column_slide(
        prs,
        "Vì sao event-driven hợp với flash sale",
        "Đặc điểm của flash sale",
        [
            "Traffic tăng đột biến trong thời gian rất ngắn.",
            "Một đơn hàng kéo theo nhiều bước xử lý phụ trợ ở phía sau.",
            "Người dùng có thể chấp nhận trạng thái trung gian như PENDING trước khi có kết quả cuối.",
        ],
        "Event-driven giúp gì",
        [
            "Nhận đơn trước rồi xử lý dần qua các consumer độc lập.",
            "Hấp thụ burst traffic tốt hơn thay vì bắt mọi bước xong trong cùng một request.",
            "Cô lập lỗi và quan sát luồng xử lý rõ hơn.",
        ],
        eyebrow="FLASH SALE",
    )

    add_two_column_slide(
        prs,
        "Vai trò của Kafka trong hệ thống này",
        "Kafka làm gì",
        [
            "Nhận event từ order-service và giữ lại trong topic.",
            "Cho các consumer downstream như inventory và payment xử lý dần theo tốc độ của chúng.",
            "Giúp producer và consumer không phải biết trực tiếp nhau.",
        ],
        "Điều cần nhấn mạnh khi nói",
        [
            "Kafka không chỉ truyền message mà còn là bộ đệm chịu tải.",
            "Khi traffic tăng, backlog và consumer lag tăng lên nhưng hệ thống chưa sập ngay.",
            "Khác biệt lớn là tải tăng được chuyển thành hàng chờ có thể quan sát.",
        ],
        eyebrow="KAFKA",
    )

    add_bullet_slide(
        prs,
        "5 lợi ích chính trong bài toán này",
        [
            "Hấp thụ burst traffic tốt hơn vì service đầu vào chỉ làm phần việc ngắn nhất.",
            "Cô lập lỗi tốt hơn vì service phụ bị chậm hoặc lỗi không nhất thiết kéo sập toàn bộ luồng.",
            "Quan sát dễ hơn nhờ có topic, lag, metric, trace và timeline đơn hàng.",
            "Dễ mở rộng hơn vì có thể thêm consumer mới mà không phải viết lại request chain.",
            "Dễ chia việc trong nhóm hơn vì các service giao tiếp qua event contract chung.",
        ],
        eyebrow="LỢI ÍCH",
    )

    add_two_column_slide(
        prs,
        "Những đánh đổi phải chấp nhận",
        "Điểm khó",
        [
            "Trạng thái cuối cùng không xuất hiện ngay lập tức mà thường đi qua PENDING rồi mới CONFIRMED hoặc CANCELLED.",
            "Debug khó hơn vì luồng đi qua nhiều topic và nhiều consumer.",
            "Muốn làm bài bản phải xử lý retry, idempotency, dead-letter và nhiều vấn đề vận hành khác.",
        ],
        "Trong phạm vi demo nhóm chọn gì",
        [
            "Tập trung chứng minh ý tưởng kiến trúc và khả năng demo trực quan.",
            "Chấp nhận đây là bản MVP chứ chưa phải production hoàn chỉnh.",
            "Làm rõ các giá trị chính: chịu tải, cô lập lỗi, quan sát luồng.",
        ],
        eyebrow="ĐÁNH ĐỔI",
    )

    add_system_demo_slide(prs)
    add_demo_flow_slide(prs)
    add_scenarios_slide(prs)

    add_two_column_slide(
        prs,
        "Câu hỏi hay gặp: cuối cùng vẫn phải chờ event, vậy khác gì sync chain",
        "Sync chain",
        [
            "Người dùng phải chờ trong suốt vòng đời của request HTTP.",
            "Nếu inventory, payment hay notification chậm thì request gốc cũng chậm theo.",
            "Tải tăng mạnh dễ biến trực tiếp thành timeout phía người dùng.",
        ],
        "Event-driven",
        [
            "Người dùng chỉ chờ đến khi hệ thống nhận đơn và ghi nhận trạng thái ban đầu.",
            "Phần chờ được chuyển vào nội bộ hệ thống, cụ thể là backlog trên Kafka.",
            "Event-driven không xóa bỏ công việc, mà tách việc nhận request khỏi việc hoàn tất toàn bộ nghiệp vụ.",
        ],
        eyebrow="TRẢ LỜI CÂU HỎI",
    )

    add_bullet_slide(
        prs,
        "Thông điệp kết thúc",
        [
            "Trong flash sale, vấn đề không chỉ là làm đúng nghiệp vụ mà còn là chịu được tải tăng đột biến.",
            "Event-driven với Kafka phù hợp vì giúp hệ thống nhận tải tốt hơn, xử lý dần phía sau và quan sát được backlog.",
            "Nói ngắn gọn: kiến trúc này không làm nghiệp vụ biến mất, mà đổi cách hệ thống chờ và đổi chỗ áp lực xuất hiện.",
        ],
        eyebrow="KẾT LUẬN",
    )

    apply_transitions(prs)
    return prs


def add_cover_slide(prs: Presentation, title: str, subtitle: str) -> None:
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    fill_bg(slide, DEEP)
    decorate_cover(slide)

    add_tag(slide, "FLASH SALE + KAFKA + EDA", 0.9, 0.76, 2.85, 0.35, TEAL, WHITE)
    add_text(slide, title, 0.92, 1.42, 8.8, 1.18, 28, WHITE, True, TITLE_FONT)
    add_text(slide, subtitle, 0.96, 2.76, 8.55, 0.95, 16, RGBColor(214, 224, 235))
    add_tag(slide, "Lý thuyết", 0.98, 4.2, 1.05, 0.32, SKY, WHITE)
    add_tag(slide, "Demo", 2.14, 4.2, 0.88, 0.32, TEAL, WHITE)
    add_tag(slide, "Tình huống flash sale", 3.12, 4.2, 2.1, 0.32, ORANGE, WHITE)

    add_metric_box(slide, 9.55, 1.22, "Mục tiêu 1", "Giải thích vì sao EDA phù hợp với flash sale", TEAL)
    add_metric_box(slide, 9.55, 2.96, "Mục tiêu 2", "Liên hệ trực tiếp với hệ thống demo của nhóm", SKY)
    add_metric_box(slide, 9.55, 4.70, "Mục tiêu 3", "Trả lời được câu hỏi khác gì sync chain", ORANGE)


def add_bullet_slide(prs: Presentation, title: str, bullets: list[str], eyebrow: str = "") -> None:
    slide, theme = new_content_slide(prs, title, eyebrow)
    add_bullets(slide, 0.94, 1.75, 11.4, 4.95, bullets, 20, theme["ink"])


def add_two_column_slide(
    prs: Presentation,
    title: str,
    left_title: str,
    left_bullets: list[str],
    right_title: str,
    right_bullets: list[str],
    eyebrow: str = "",
) -> None:
    slide, theme = new_content_slide(prs, title, eyebrow)
    add_panel(slide, 0.72, 1.66, 5.88, 4.94, left_title, theme)
    add_panel(slide, 6.75, 1.66, 5.86, 4.94, right_title, theme)
    add_bullets(slide, 0.98, 2.34, 5.15, 3.9, left_bullets, 17, theme["ink"])
    add_bullets(slide, 7.03, 2.34, 5.08, 3.9, right_bullets, 17, theme["ink"])


def add_table_slide(
    prs: Presentation,
    title: str,
    headers: list[str],
    rows: list[list[str]],
    eyebrow: str = "",
) -> None:
    slide, theme = new_content_slide(prs, title, eyebrow)

    plate = slide.shapes.add_shape(
        MSO_AUTO_SHAPE_TYPE.ROUNDED_RECTANGLE,
        Inches(0.68),
        Inches(1.58),
        Inches(11.98),
        Inches(4.98),
    )
    plate.fill.solid()
    plate.fill.fore_color.rgb = PANEL
    plate.line.color.rgb = theme["accent"]
    plate.line.width = Pt(1.0)

    table = slide.shapes.add_table(
        len(rows) + 1,
        len(headers),
        Inches(0.84),
        Inches(1.92),
        Inches(11.66),
        Inches(4.0),
    ).table

    for idx, header in enumerate(headers):
        cell = table.cell(0, idx)
        cell.text = header
        style_table_cell(cell, theme["band"], WHITE, True)

    for row_idx, row in enumerate(rows, start=1):
        for col_idx, value in enumerate(row):
            cell = table.cell(row_idx, col_idx)
            cell.text = value
            fill = PANEL if row_idx % 2 else RGBColor(243, 247, 252)
            style_table_cell(cell, fill, theme["ink"], False)

    table.columns[0].width = Inches(2.2)
    table.columns[1].width = Inches(4.75)
    table.columns[2].width = Inches(4.71)


def add_architecture_slide(prs: Presentation) -> None:
    slide, theme = new_content_slide(prs, "Các thành phần cơ bản của mô hình này", "THÀNH PHẦN")
    nodes = [
        (0.72, 2.1, 2.22, 1.25, "Event", "Thông tin mô tả một việc đã xảy ra trong hệ thống."),
        (3.18, 2.1, 2.22, 1.25, "Producer", "Service phát ra event khi có thay đổi."),
        (5.64, 2.1, 2.22, 1.25, "Kafka", "Nơi trung gian nhận event và phân phối cho các consumer."),
        (8.10, 2.1, 2.22, 1.25, "Consumer", "Service nhận event và xử lý tiếp phần việc của mình."),
        (10.56, 2.1, 1.94, 1.25, "Lag / queue", "Cho thấy hệ thống đang còn bao nhiêu việc phía sau."),
    ]
    for left, top, width, height, heading, body in nodes:
        add_node(slide, left, top, width, height, heading, body, theme)
    for start_x in [2.96, 5.42, 7.88, 10.34]:
        add_arrow(slide, start_x, 2.77, start_x + 0.24, 2.77, theme["accent"])

    add_note_band(
        slide,
        "Ví dụ trong demo: order-service phát order.created, inventory-service phát inventory.reserved hoặc inventory.rejected, payment-service phát payment.succeeded.",
        theme,
    )


def add_flow_slide(prs: Presentation) -> None:
    slide, theme = new_content_slide(prs, "Một request đi qua hệ thống như thế nào", "LUỒNG XỬ LÝ")
    steps = [
        ("1. Mua ngay", "Người dùng bấm mua trên storefront."),
        ("2. Tạo đơn PENDING", "order-service lưu đơn ban đầu vào PostgreSQL."),
        ("3. Phát order.created", "Kafka nhận event để các service khác xử lý tiếp."),
        ("4. Xử lý phía sau", "inventory và payment xử lý dần thông qua consumer."),
        ("5. Ra kết quả cuối", "Đơn được CONFIRMED hoặc CANCELLED."),
    ]
    left = 0.56
    for index, (heading, body) in enumerate(steps):
        accent = theme["accent"] if index in (2, 4) else SKY
        add_step(slide, left, 2.08, 2.32, 1.62, heading, body, accent)
        if index < len(steps) - 1:
            add_arrow(slide, left + 2.32, 2.9, left + 2.57, 2.9, theme["accent"])
        left += 2.47

    add_note_band(
        slide,
        "Điểm khác với sync chain: người dùng không phải chờ qua toàn bộ chuỗi inventory -> payment -> notification ngay trong cùng request HTTP.",
        theme,
    )


def add_system_demo_slide(prs: Presentation) -> None:
    slide, theme = new_content_slide(prs, "Hệ thống demo của nhóm gồm những gì", "HỆ THỐNG DEMO")
    add_panel(slide, 0.72, 1.66, 5.88, 4.92, "Các thành phần chính", theme)
    add_panel(slide, 6.75, 1.66, 5.86, 4.92, "Các event chính", theme)
    add_bullets(
        slide,
        0.98,
        2.34,
        5.12,
        3.9,
        [
            "storefront và admin CMS",
            "order-service, inventory-service, payment-service",
            "notification-service và analytics-service",
            "PostgreSQL và Kafka 3 node KRaft",
        ],
        17,
        theme["ink"],
    )
    add_bullets(
        slide,
        7.02,
        2.34,
        5.08,
        3.9,
        [
            "order.created",
            "inventory.reserved / inventory.rejected",
            "payment.succeeded / payment.failed",
            "order.confirmed / order.cancelled",
            "notification.sent",
        ],
        17,
        theme["ink"],
    )


def add_demo_flow_slide(prs: Presentation) -> None:
    slide, theme = new_content_slide(prs, "Luồng sự kiện trong demo", "LIÊN HỆ DEMO")
    add_step(slide, 0.7, 2.0, 2.05, 1.38, "Storefront", "Người dùng bấm Mua ngay", SKY)
    add_step(slide, 3.08, 2.0, 2.05, 1.38, "order-service", "Tạo order PENDING + phát order.created", TEAL)
    add_step(slide, 5.46, 2.0, 2.05, 1.38, "inventory-service", "Giữ hàng hoặc từ chối", ORANGE)
    add_step(slide, 7.84, 2.0, 2.05, 1.38, "payment-service", "Xử lý khi đã giữ được hàng", SKY)
    add_step(slide, 10.22, 2.0, 2.05, 1.38, "notification / analytics", "Thông báo và ghi nhận số liệu", TEAL)
    for start_x in [2.74, 5.12, 7.5, 9.88]:
        add_arrow(slide, start_x, 2.68, start_x + 0.24, 2.68, theme["accent"])

    add_panel(slide, 0.75, 4.12, 5.9, 1.72, "Điểm cần nhấn", theme)
    add_panel(slide, 6.75, 4.12, 5.9, 1.72, "Vì sao luồng này hợp lý hơn", theme)
    add_bullets(
        slide,
        0.98,
        4.6,
        5.2,
        1.0,
        [
            "payment-service chỉ xử lý sau khi inventory đã giữ hàng thành công",
            "nếu hết hàng thì đơn bị hủy sớm, không thanh toán rồi mới biết lỗi",
        ],
        16,
        theme["ink"],
    )
    add_bullets(
        slide,
        6.98,
        4.6,
        5.2,
        1.0,
        [
            "sát thực tế flash sale hơn",
            "giảm bước xử lý thừa ở những đơn chắc chắn không thành công",
        ],
        16,
        theme["ink"],
    )


def add_scenarios_slide(prs: Presentation) -> None:
    slide, theme = new_content_slide(prs, "4 kịch bản demo nên trình bày", "KỊCH BẢN")

    items = [
        ("1. Bình thường", "Một đơn còn hàng đi qua order.created -> inventory.reserved -> payment.succeeded -> order.confirmed -> notification.sent"),
        ("2. Spike", "Chạy burst traffic, nhìn Kafka UI và Grafana để thấy backlog và lag tăng rồi giảm dần"),
        ("3. Payment slow", "Làm chậm payment-service để chứng minh một service chậm không làm chết cả hệ thống ngay"),
        ("4. Notification down", "Dừng notification-service để chứng minh service phụ lỗi không nhất thiết làm hỏng nghiệp vụ lõi"),
    ]

    top = 1.76
    for heading, body in items:
        card = slide.shapes.add_shape(
            MSO_AUTO_SHAPE_TYPE.ROUNDED_RECTANGLE,
            Inches(0.82),
            Inches(top),
            Inches(11.72),
            Inches(0.95),
        )
        card.fill.solid()
        card.fill.fore_color.rgb = PANEL
        card.line.color.rgb = theme["accent"]
        card.line.width = Pt(1.0)
        add_text(slide, heading, 1.04, top + 0.12, 2.0, 0.22, 15, theme["band"], True, TITLE_FONT)
        add_text(slide, body, 3.1, top + 0.1, 8.8, 0.42, 12, theme["ink"])
        top += 1.08

    add_note_band(
        slide,
        "Khi demo nên luôn quay lại 3 ý: nhận tải tốt hơn, cô lập lỗi tốt hơn và quan sát luồng xử lý rõ hơn.",
        theme,
    )


def new_content_slide(prs: Presentation, title: str, eyebrow: str = ""):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    theme = THEMES[(len(prs.slides) - 2) % len(THEMES)]
    decorate_content(slide, theme)

    add_text(slide, title, 0.72, 0.4, 10.1, 0.56, 24, WHITE, True, TITLE_FONT)
    if eyebrow:
        add_tag(slide, eyebrow, 0.74, 1.08, 1.72, 0.3, theme["accent"], WHITE)
    add_text(slide, "Flash Sale + Event-Driven + Kafka", 9.96, 6.95, 2.55, 0.18, 9, SLATE, False, BODY_FONT)
    add_text(slide, f"{len(prs.slides):02d}", 12.18, 0.2, 0.42, 0.22, 11, WHITE, True, BODY_FONT)
    return slide, theme


def decorate_cover(slide) -> None:
    add_soft_shape(slide, MSO_AUTO_SHAPE_TYPE.OVAL, 8.72, 0.42, 4.0, 4.0, RGBColor(17, 94, 89))
    add_soft_shape(slide, MSO_AUTO_SHAPE_TYPE.OVAL, -0.62, 4.96, 3.05, 3.05, RGBColor(12, 74, 110))
    add_soft_shape(slide, MSO_AUTO_SHAPE_TYPE.PARALLELOGRAM, 8.0, -0.34, 5.1, 7.74, RGBColor(14, 29, 53), -10)
    add_soft_shape(slide, MSO_AUTO_SHAPE_TYPE.PARALLELOGRAM, 8.68, -0.24, 3.7, 7.56, RGBColor(30, 64, 116), -10)


def decorate_content(slide, theme: dict[str, RGBColor]) -> None:
    fill_bg(slide, theme["bg"])
    band = slide.shapes.add_shape(MSO_AUTO_SHAPE_TYPE.RECTANGLE, Inches(0), Inches(0), Inches(13.333), Inches(1.3))
    band.fill.solid()
    band.fill.fore_color.rgb = theme["band"]
    band.line.fill.background()
    add_soft_shape(slide, MSO_AUTO_SHAPE_TYPE.OVAL, 10.15, 1.0, 2.85, 2.85, theme["soft1"])
    add_soft_shape(slide, MSO_AUTO_SHAPE_TYPE.OVAL, -0.82, 4.98, 3.0, 3.0, theme["soft2"])
    add_soft_shape(slide, MSO_AUTO_SHAPE_TYPE.PARALLELOGRAM, 9.6, 0.92, 3.6, 6.52, theme["soft2"], -8)


def fill_bg(slide, color: RGBColor) -> None:
    bg = slide.background.fill
    bg.solid()
    bg.fore_color.rgb = color


def add_soft_shape(slide, shape_type, left: float, top: float, width: float, height: float, color: RGBColor, rotation=0):
    shape = slide.shapes.add_shape(shape_type, Inches(left), Inches(top), Inches(width), Inches(height))
    shape.fill.solid()
    shape.fill.fore_color.rgb = color
    shape.line.fill.background()
    if rotation:
        shape.rotation = rotation


def add_text(
    slide,
    text: str,
    left: float,
    top: float,
    width: float,
    height: float,
    size: int,
    color: RGBColor,
    bold: bool = False,
    font_name: str = BODY_FONT,
) -> None:
    box = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(height))
    frame = box.text_frame
    frame.word_wrap = True
    paragraph = frame.paragraphs[0]
    run = paragraph.add_run()
    run.text = text
    run.font.name = font_name
    run.font.size = Pt(size)
    run.font.color.rgb = color
    run.font.bold = bold


def add_bullets(slide, left: float, top: float, width: float, height: float, bullets: Iterable[str], size: int, color: RGBColor) -> None:
    box = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(height))
    frame = box.text_frame
    frame.word_wrap = True
    frame.clear()
    for index, bullet in enumerate(bullets):
        paragraph = frame.paragraphs[0] if index == 0 else frame.add_paragraph()
        paragraph.text = bullet
        paragraph.level = 0
        paragraph.font.name = BODY_FONT
        paragraph.font.size = Pt(size)
        paragraph.font.color.rgb = color
        paragraph.space_after = Pt(9)
        paragraph.bullet = True


def add_tag(slide, text: str, left: float, top: float, width: float, height: float, fill: RGBColor, text_color: RGBColor) -> None:
    tag = slide.shapes.add_shape(
        MSO_AUTO_SHAPE_TYPE.ROUNDED_RECTANGLE,
        Inches(left),
        Inches(top),
        Inches(width),
        Inches(height),
    )
    tag.fill.solid()
    tag.fill.fore_color.rgb = fill
    tag.line.fill.background()
    box = slide.shapes.add_textbox(Inches(left), Inches(top + 0.01), Inches(width), Inches(height))
    paragraph = box.text_frame.paragraphs[0]
    paragraph.alignment = PP_ALIGN.CENTER
    run = paragraph.add_run()
    run.text = text
    run.font.name = BODY_FONT
    run.font.size = Pt(10)
    run.font.bold = True
    run.font.color.rgb = text_color


def add_metric_box(slide, left: float, top: float, title: str, body: str, accent: RGBColor) -> None:
    shape = slide.shapes.add_shape(
        MSO_AUTO_SHAPE_TYPE.ROUNDED_RECTANGLE,
        Inches(left),
        Inches(top),
        Inches(2.9),
        Inches(1.34),
    )
    shape.fill.solid()
    shape.fill.fore_color.rgb = RGBColor(18, 24, 38)
    shape.line.color.rgb = accent
    shape.line.width = Pt(1.2)
    add_text(slide, title, left + 0.14, top + 0.16, 2.35, 0.24, 13, WHITE, True, TITLE_FONT)
    add_text(slide, body, left + 0.14, top + 0.48, 2.4, 0.56, 10, RGBColor(203, 213, 225))


def add_panel(slide, left: float, top: float, width: float, height: float, title: str, theme: dict[str, RGBColor]) -> None:
    panel = slide.shapes.add_shape(
        MSO_AUTO_SHAPE_TYPE.ROUNDED_RECTANGLE,
        Inches(left),
        Inches(top),
        Inches(width),
        Inches(height),
    )
    panel.fill.solid()
    panel.fill.fore_color.rgb = PANEL
    panel.line.color.rgb = theme["accent"]
    panel.line.width = Pt(1.0)
    add_soft_shape(slide, MSO_AUTO_SHAPE_TYPE.RECTANGLE, left, top, width, 0.13, theme["accent"])
    add_text(slide, title, left + 0.18, top + 0.18, width - 0.35, 0.26, 18, theme["band"], True, TITLE_FONT)


def add_node(slide, left: float, top: float, width: float, height: float, heading: str, body: str, theme: dict[str, RGBColor]) -> None:
    node = slide.shapes.add_shape(
        MSO_AUTO_SHAPE_TYPE.ROUNDED_RECTANGLE,
        Inches(left),
        Inches(top),
        Inches(width),
        Inches(height),
    )
    node.fill.solid()
    node.fill.fore_color.rgb = PANEL
    node.line.color.rgb = theme["accent"]
    node.line.width = Pt(1.0)
    add_soft_shape(slide, MSO_AUTO_SHAPE_TYPE.RECTANGLE, left, top, width, 0.12, theme["accent"])
    add_text(slide, heading, left + 0.14, top + 0.18, width - 0.24, 0.24, 14, theme["band"], True, TITLE_FONT)
    add_text(slide, body, left + 0.14, top + 0.5, width - 0.24, 0.5, 10, SLATE)


def add_step(slide, left: float, top: float, width: float, height: float, heading: str, body: str, accent: RGBColor) -> None:
    step = slide.shapes.add_shape(
        MSO_AUTO_SHAPE_TYPE.ROUNDED_RECTANGLE,
        Inches(left),
        Inches(top),
        Inches(width),
        Inches(height),
    )
    step.fill.solid()
    step.fill.fore_color.rgb = PANEL
    step.line.color.rgb = accent
    step.line.width = Pt(1.4)
    add_soft_shape(slide, MSO_AUTO_SHAPE_TYPE.RECTANGLE, left, top, width, 0.16, accent)
    add_text(slide, heading, left + 0.14, top + 0.2, width - 0.26, 0.26, 14, NAVY, True, TITLE_FONT)
    add_text(slide, body, left + 0.14, top + 0.6, width - 0.26, 0.56, 10, SLATE)


def add_arrow(slide, start_x: float, start_y: float, end_x: float, end_y: float, color: RGBColor) -> None:
    connector = slide.shapes.add_connector(
        MSO_CONNECTOR_TYPE.STRAIGHT,
        Inches(start_x),
        Inches(start_y),
        Inches(end_x),
        Inches(end_y),
    )
    connector.line.color.rgb = color
    connector.line.width = Pt(2)


def add_note_band(slide, text: str, theme: dict[str, RGBColor]) -> None:
    band = slide.shapes.add_shape(
        MSO_AUTO_SHAPE_TYPE.ROUNDED_RECTANGLE,
        Inches(0.75),
        Inches(4.36),
        Inches(11.88),
        Inches(1.4),
    )
    band.fill.solid()
    band.fill.fore_color.rgb = PANEL
    band.line.color.rgb = theme["accent"]
    band.line.width = Pt(1.0)
    add_text(slide, text, 0.98, 4.68, 11.25, 0.72, 17, theme["ink"])


def style_table_cell(cell, fill: RGBColor, font_color: RGBColor, bold: bool) -> None:
    cell.fill.solid()
    cell.fill.fore_color.rgb = fill
    for paragraph in cell.text_frame.paragraphs:
        for run in paragraph.runs:
            run.font.name = BODY_FONT
            run.font.size = Pt(13)
            run.font.color.rgb = font_color
            run.font.bold = bold
        paragraph.alignment = PP_ALIGN.LEFT


def apply_transitions(prs: Presentation) -> None:
    for slide in prs.slides:
        slide_xml = slide._element
        for transition in slide_xml.xpath("./p:transition"):
            slide_xml.remove(transition)
        transition = parse_xml(f'<p:transition {nsdecls("p")} spd="med" advClick="1"><p:fade/></p:transition>')
        clr_map = slide_xml.xpath("./p:clrMapOvr")
        if clr_map:
            clr_map[0].addnext(transition)
        else:
            slide_xml.cSld.addnext(transition)


def save_presentation(prs: Presentation) -> Path:
    try:
        prs.save(OUTPUT)
        return OUTPUT
    except PermissionError:
        try:
            prs.save(FALLBACK_OUTPUT)
            return FALLBACK_OUTPUT
        except PermissionError:
            timestamp = datetime.now().strftime("%Y%m%d-%H%M%S")
            rollover = Path(__file__).with_name(f"event-driven-architecture-export-{timestamp}.pptx")
            prs.save(rollover)
            return rollover


def main() -> None:
    prs = build_presentation()
    output = save_presentation(prs)
    print(f"Created {output}")


if __name__ == "__main__":
    main()
