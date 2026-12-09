# BikeShop

Ứng dụng cửa hàng xe đạp dùng React và Vite. Các hàm trong `src/services/fakeApi.ts` mô phỏng request API và lưu dữ liệu trong `localStorage` của trình duyệt. Sản phẩm, tài khoản, giỏ hàng, địa chỉ, đơn hàng, yêu thích, đánh giá, đổi trả và thông báo đều dùng chung cách này.

## Chạy dự án

```bash
npm install
npm run dev
```

Trên Windows PowerShell, có thể chạy `npm.cmd run dev`. Lệnh này chạy giao diện Vite cùng API Node.js. Dữ liệu cửa hàng vẫn dùng Fake API trong trình duyệt; API Node.js chỉ cần cho luồng ký và xác minh giao dịch VNPay sandbox.

Nếu chỉ chạy giao diện Fake API và **không cần khởi động API Node.js** (không test VNPay), dùng lệnh:

```bash
npm run dev:web
```

## Dữ liệu

Các collection được lưu dưới các khóa `bike_fake_bikes`, `bike_fake_users`, `bike_fake_carts`, `bike_fake_orders`, `bike_fake_addresses`, `bike_fake_favorites`, `bike_fake_reviews`, `bike_fake_returnRequests` và `bike_fake_notifications`. Dữ liệu xe ban đầu được lấy từ `src/data/bikes.json` rồi lưu vào `localStorage` ở lần mở đầu tiên.

Tài khoản demo: `an.tran@example.com`, `demo@bikeshop.vn`, `viewer@bikeshop.vn` hoặc `content@bikeshop.vn`; mật khẩu là `password123`. Tài khoản `viewer` chỉ xem; tài khoản `content-manager` có quyền quản lý nội dung và sản phẩm.

Fake API này mô phỏng CRUD cho bài tập, không cung cấp bảo mật hay đồng bộ dữ liệu giữa các trình duyệt. Mỗi trình duyệt có bộ `localStorage` riêng. Dữ liệu cũ từ một số khóa localStorage được chuyển sang cấu trúc mới khi người dùng mở các chức năng tương ứng.

## VNPay sandbox

1. Đăng ký thông tin kết nối thử nghiệm tại [cổng đăng ký sandbox VNPay](https://sandbox.vnpayment.vn/devreg/).
2. Sao chép `.env.example` thành `.env`, rồi điền `VNPAY_TMN_CODE` và `VNPAY_HASH_SECRET` do VNPay cấp. Không đưa file `.env` hoặc khóa bí mật lên GitHub hay frontend.
3. Chạy `npm run dev`, chọn **Cổng thanh toán VNPay (sandbox)** ở bước thanh toán. API tạo URL ký giao dịch, trình duyệt chuyển sang sandbox; đơn chỉ được ghi vào Fake API của trình duyệt sau khi máy chủ xác minh kết quả thành công.
4. Khi chạy trên `localhost` chưa có URL HTTPS công khai cho IPN, endpoint `/api/payments/vnpay/return` mặc định tự xác minh chữ ký HMAC-SHA512, mã merchant và số tiền để xác nhận kết quả thanh toán. Nếu muốn cấu hình IPN thật qua tunnel HTTPS trỏ đến `/api/payments/vnpay/ipn` và chỉ chốt đơn qua IPN, đặt `VNPAY_REQUIRE_IPN=true` trong `.env`. URL Return mặc định dùng Vite proxy ở `http://localhost:5173/api/payments/vnpay/return`; nếu đổi cổng hoặc dùng tunnel thì cập nhật `.env`.

Mã ký chỉ được đọc ở Node.js từ `.env`. Giao dịch và đơn hàng của project vẫn là dữ liệu demo; đây chưa phải hệ thống bán hàng để nhận tiền thật. Tài liệu chính thức: [kết nối Cổng thanh toán VNPay](https://sandbox.vnpayment.vn/apis/docs/thanh-toan-pay/pay.html), [mô hình kết nối và IPN](https://sandbox.vnpayment.vn/apis/docs/mo-hinh-ket-noi/), [phân biệt Return URL và IPN](https://sandbox.vnpayment.vn/apis/docs/faqs/).
