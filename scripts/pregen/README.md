# Pre-gen content scripts

Sinh curated content offline cho Tab 1 Learning + RolePlay loại B (ROLEPLAY).

## Setup

```bash
cd linaoi-v3
python -m venv .venv
source .venv/bin/activate
pip install -r scripts/pregen/requirements.txt

cp .env.example .env  # rồi điền DB_*, OPENAI_API_KEY
```

`.env` cần:
```
DB_HOST=...
DB_PORT=5432
DB_NAME=...
DB_USER=...
DB_PASSWORD=...
OPENAI_API_KEY=sk-...
```

## Chạy

Sinh cho TẤT CẢ lesson (~233):
```bash
python -m scripts.pregen.gen_learning
```

Sinh cho 1 lesson cụ thể:
```bash
python -m scripts.pregen.gen_learning 42
```

Sinh cho roleplay (loại ROLEPLAY):
```bash
python -m scripts.pregen.gen_roleplay
python -m scripts.pregen.gen_roleplay 7   # 1 cụ thể
```

## Cost estimate

- ~4 lượt gọi GPT-4o-mini / lesson * 233 lesson ≈ 1000 calls ≈ $5–15
- ~3 lượt gọi / roleplay scenario * N ≈ $1–5

## Idempotent

Script dùng `UPSERT ON CONFLICT` → chạy lại không tạo dup, chỉ overwrite.

## Custom RolePlay

Loại C (typeLearning=CUSTOM) **không pre-gen** — agent gen on-the-fly tại runtime.
