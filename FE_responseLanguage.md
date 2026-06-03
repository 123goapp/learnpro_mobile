# FE Integration — "Ngôn ngữ của gia sư" (`responseLanguage`)

> Tính năng cho phép user chọn **ngôn ngữ Tutor NÓI / CHÀO / DẠY**, tách khỏi
> `nativeLanguage` (ngôn ngữ DỊCH nghĩa từ vựng). **ADD-only** — không đổi
> field/endpoint cũ. Backend + agent đã deploy & verify trên Server B.

Base URL prefix: `/learn-pro/v1` · Auth: `Authorization: Bearer <token>`

---

## 1. Lưu (khi user chọn trong Settings)

**`PATCH /profiles/user/{userId}/preferences`**

Body — tất cả field optional, chỉ gửi field thay đổi:

```jsonc
{
  "nativeLanguage": "English (English)",          // cũ — ngôn ngữ dịch nghĩa từ vựng
  "responseLanguage": "Vietnamese (Tiếng Việt)",  // MỚI — ngôn ngữ Tutor nói/chào/dạy
  "responseLength": "SHORT",                       // cũ — giữ nguyên
  "feedbackStyle": "ENCOURAGING"                   // cũ — giữ nguyên
}
```

- `responseLanguage`: **chuỗi free-form** (gửi đúng label đang hiển thị ở picker,
  vd `"Vietnamese (Tiếng Việt)"`, `"English"`, `"Spanish"`). KHÔNG phải enum.

Response:

```jsonc
{
  "success": true,
  "message": "Preferences updated successfully",
  "data": {
    "userId": "…",
    "nativeLanguage": "English (English)",
    "responseLanguage": "Vietnamese (Tiếng Việt)",
    "responseLength": "SHORT",
    "feedbackStyle": "ENCOURAGING"
  }
}
```

---

## 2. Đọc (để pre-fill picker)

**`GET /profiles/profile/{userId}/settings`**

```jsonc
{
  "data": {
    "profile": {
      "nativeLanguage": "English (English)",
      "responseLanguage": null,   // MỚI — null nếu user chưa chọn ngôn ngữ Tutor riêng
      "...": "..."
    }
  }
}
```

---

## 3. Quy tắc nghiệp vụ

| Field | Ý nghĩa | Khi rỗng |
|---|---|---|
| `nativeLanguage` | Ngôn ngữ **dịch nghĩa từ vựng** tiếng Anh | (đã có) |
| `responseLanguage` **(mới)** | Ngôn ngữ **Tutor nói/chào/dạy/giải thích** | `null` → tự dùng `nativeLanguage` |

- `responseLanguage = null` → picker hiển thị mặc định = `nativeLanguage`.
- Sau khi lưu: ở **màn Learning (Tab 1)** gia sư chào + dạy bằng `responseLanguage`;
  riêng nghĩa từ vựng tiếng Anh vẫn dịch sang `nativeLanguage`.
- Không cần đổi gì với `responseLength` / `feedbackStyle`.
- Nếu FE chưa gửi `responseLanguage`, mọi thứ hoạt động y như cũ (gia sư dạy bằng
  `nativeLanguage`) → có thể tích hợp dần.
