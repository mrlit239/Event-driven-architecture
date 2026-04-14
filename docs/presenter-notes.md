# Presenter Notes

## Slide 1 - Event-Driven Architecture cho bài toán Flash Sale

Mở đầu:

> Tôi muốn giải thích Event-Driven Architecture bằng đúng một bài toán rất thực tế: flash sale, nơi traffic tăng rất mạnh trong thời gian ngắn.

## Slide 2 - Hôm nay tôi sẽ đi theo mạch này

Nói ngắn:

- bài toán flash sale khó ở đâu
- event-driven là gì
- Kafka đứng ở vị trí nào
- demo của nhóm chứng minh điều gì

## Slide 3 - Mở đầu: vì sao flash sale khó

Thông điệp chính:

> Khó nhất không chỉ là nghiệp vụ, mà là việc nhiều bước phải chạy cùng lúc khi traffic tăng đột biến.

Nhấn:

- sync chain rất dễ chậm dây chuyền
- chỉ cần một service chậm là request người dùng bị kéo dài

## Slide 4 - Event-driven architecture là gì

Câu dễ nói:

> Khi một việc xảy ra, hệ thống phát ra một “tin”, và những phần liên quan tự nhận tin đó để làm việc của mình.

## Slide 5 - Các thành phần cơ bản

Giải thích theo ngôn ngữ đời thường:

- `event`: tin báo có việc vừa xảy ra
- `producer`: nơi phát tin
- `Kafka`: nơi giữ và chuyển tin
- `consumer`: nơi nhận tin và làm việc

## Slide 6 - So sánh với sync chain

Câu chốt:

> Khác biệt lớn nhất không phải là có phải chờ hay không, mà là ai phải chờ và chờ ở đâu.

## Slide 7 - Luồng xử lý tổng quát

Nói theo từng bước:

1. nhận request
2. ghi nhận trạng thái ban đầu
3. phát event
4. service phía sau xử lý dần
5. trạng thái cuối cùng xuất hiện sau

## Slide 8 - Vì sao event-driven hợp với flash sale

Nhấn 3 ý:

- traffic tăng rất nhanh
- có nhiều tác vụ phía sau một đơn hàng
- người dùng có thể chấp nhận `PENDING` trong lúc hệ thống xử lý tiếp

## Slide 9 - Vai trò của Kafka

Câu nên nói:

> Kafka không chỉ chuyển tin. Kafka còn là nơi giúp hệ thống giữ áp lực tăng tải ở nội bộ dưới dạng backlog.

## Slide 10 - 5 lợi ích chính

Tóm tắt:

- nhận đơn nhanh hơn
- giảm ảnh hưởng dây chuyền
- dễ quan sát lag và backlog
- dễ thêm service mới
- dễ chia việc cho các nhóm

## Slide 11 - Những đánh đổi phải chấp nhận

Nói thẳng:

- trạng thái cuối không đến ngay
- debug khó hơn
- cần để ý retry, idempotency, dead-letter nếu làm bản production

## Slide 12 - Hệ thống demo của nhóm

Giới thiệu:

- storefront
- order-service
- PostgreSQL
- Kafka
- inventory, payment, notification, analytics

## Slide 13 - Luồng event trong demo

Câu chốt:

> Demo này không cố làm nhiều nghiệp vụ. Nó chỉ tập trung chứng minh luồng `order.created -> inventory -> payment -> order.confirmed`.

## Slide 14 - 4 kịch bản demo

Nói rõ:

- bình thường
- spike
- payment slow
- notification down

Mỗi kịch bản trả lời một câu hỏi khác nhau về kiến trúc.

## Slide 15 - Câu hỏi hay gặp

Nói đúng ý này:

> Event-driven không xóa việc phải chờ. Nó chuyển phần chờ từ người dùng sang nội bộ hệ thống.

## Slide 16 - Kết luận

Chốt bài:

> Với flash sale, Event-Driven Architecture phù hợp vì nó giúp nhận tải tốt hơn, tách lỗi tốt hơn và cho chúng ta nhìn thấy luồng xử lý rõ hơn qua Kafka backlog và consumer lag.
