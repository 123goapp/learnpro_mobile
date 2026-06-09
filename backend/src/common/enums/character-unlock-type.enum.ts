/**
 * Loại unlock của Tutor (Character) — theo data "Loại unlock Tutor" trong
 * LearnPro_Voice_Tutor_V1.0:
 *  - FREE    : Tutor mặc định miễn phí (vd Ava) — luôn dùng được, kể cả user FREE
 *              sau khi hết trial. TTS = OpenAI.
 *  - PREMIUM : Tutor cao cấp (vd Lina/Noah/Milo) — chỉ mở khi đang trong phiên
 *              dùng thử Premium (lần đầu mở app) hoặc user PAID. TTS = ElevenLabs.
 *  - COIN    : Tutor mở khoá bằng xu (lưu ở user_character_ownerships).
 *
 * ADDITIVE: cột mới `unlock_type`, không thay thế `price`. Có thể suy ra tương
 * thích ngược (price=0 + unlock_type=FREE/PREMIUM; price>0 ~ COIN).
 */
export enum CharacterUnlockType {
  FREE = 'FREE',
  PREMIUM = 'PREMIUM',
  COIN = 'COIN',
}
