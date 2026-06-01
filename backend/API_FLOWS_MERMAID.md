# Toàn bộ Luồng API (Mermaid Diagrams)

Tài liệu này cung cấp sơ đồ tuần tự (Sequence Diagram) bằng code Mermaid cho các nhóm API chính trong dự án. Tất cả các response cuối cùng trả về Client đều đi qua **CustomInterceptor** để chuẩn hóa định dạng thành format: 
`{ success: boolean, data: any, timestamp: string }`.

---

## 1. Auth API Flow (Xác Thực & Thiết Bị)

Auth API quản lý việc login/register (thông qua deviceId hoặc social) và quản lý session token.

```mermaid
sequenceDiagram
    autonumber
    participant Client
    participant AuthController
    participant CustomInterceptor
    participant AuthService
    participant Database

    Note over Client,Database: 1. Đăng nhập bằng Device (Tạo User Ẩn danh nếu chưa có)
    Client->>AuthController: POST /api/v1/auth/login/device <br/> { deviceId, deviceCategory, deviceInfo? }
    AuthController->>AuthService: loginDevice(dto)
    AuthService->>Database: Find Existing Device & User
    alt Device Không Tồn Tại
        AuthService->>Database: Creates new User (Anonymous) & Device
    end
    Database-->>AuthService: Entity (User/Device)
    AuthService->>AuthService: Generate JWT Tokens (Access, Refresh)
    AuthService-->>AuthController: Returns { tokens, user }
    AuthController->>CustomInterceptor: Lọc & Chuẩn hóa JSON
    CustomInterceptor-->>Client: { success: true, data: { tokens, user }, timestamp }

    Note over Client,Database: 2. Đăng xuất (Logout)
    Client->>AuthController: POST /api/v1/auth/logout <br/> Header: Bearer Token
    AuthController->>AuthService: logout(userId, deviceCat, sessionId)
    AuthService->>Database: Remove active session in Redis/DB
    AuthService-->>AuthController: { success: true }
    AuthController->>CustomInterceptor: Lọc & Chuẩn hóa JSON
    CustomInterceptor-->>Client: { success: true, data: { success: true }, timestamp }
```

---

## 2. Character API Flow (Cửa Hàng Nhân Vật)

Quản lý việc xem danh sách nhân vật, mua nhân vật (trừ tiền - balance) và chọn nhân vật.

```mermaid
sequenceDiagram
    autonumber
    participant Client
    participant CharacterController
    participant CustomInterceptor
    participant CharacterService
    participant Database

    Note over Client,Database: 1. Xem danh sách Character
    Client->>CharacterController: GET /api/v1/characters?page=1&limit=10
    CharacterController->>CharacterService: findAll(query)
    CharacterService->>Database: Fetch characters (With Cache)
    Database-->>CharacterService: [ rows ] + meta
    CharacterService-->>CharacterController: items, meta
    CharacterController->>CustomInterceptor: Lọc & Chuẩn hóa JSON
    CustomInterceptor-->>Client: { success: true, data: { items, meta }, timestamp }

    Note over Client,Database: 2. Mua Character (Purchase)
    Client->>CharacterController: POST /api/v1/characters/:id/purchase <br/> Header: Bearer Token | { userId }
    CharacterController->>CharacterService: purchase(characterId, { userId })
    CharacterService->>Database: Validate User & Character
    CharacterService->>Database: Check UserCharacterOwnership
    alt Đã sở hữu
        CharacterService-->>CharacterController: Return early (Success - Already Owned)
    else Chưa sở hữu
        CharacterService->>CharacterService: Check user.balance >= character.price
        alt balance < price
            CharacterService-->>Client: X - 400 Bad Request (Insufficient balance)
        else balance >= price
            CharacterService->>Database: TRANSACTION: Set user.balance = balance - price
            CharacterService->>Database: TRANSACTION: Insert UserCharacterOwnership
            Database-->>CharacterService: Ownership Entity
            CharacterService->>CharacterService: Clear User Cache
        end
    end
    CharacterService-->>CharacterController: Return data
    CharacterController->>CustomInterceptor: Lọc & Chuẩn hóa JSON
    CustomInterceptor-->>Client: { success: true, data, timestamp }
    
    Note over Client,Database: 3. Chọn Character (Select)
    Client->>CharacterController: POST /api/v1/characters/:id/select <br/> Header: Bearer Token | { userId }
    CharacterController->>CharacterService: select(characterId, { userId })
    CharacterService->>Database: Validate Ownership in UserCharacterOwnership
    alt Không Sở Hữu
        CharacterService-->>Client: X - 400 Bad Request (Character not owned)
    else Đã Sở Hữu
        CharacterService->>Database: Update user.selectedCharacterId = characterId
        Database-->>CharacterService: Mutated User Entity
    end
    CharacterService-->>CharacterController: Return data
    CharacterController->>CustomInterceptor: Lọc & Chuẩn hóa JSON
    CustomInterceptor-->>Client: { success: true, data, timestamp }
```

---

## 3. Learning & History API Flow (Học Tập & Tiến Độ)

Quản lý lộ trình học tập, cây bài học, và tiến độ hoàn thành các kịch bản roleplay/chatbot.

```mermaid
sequenceDiagram
    autonumber
    participant Client
    participant LearningController
    participant CustomInterceptor
    participant Service (Learning/History)
    participant Database

    Note over Client,Database: 1. Lấy Lộ Trình/Cây Bài Học (Tree)
    Client->>LearningController: GET /api/v1/learning/all <br/> Header: x-native-language
    LearningController->>Service (Learning/History): findAllLevel(lang)
    Service (Learning/History)->>Database: Query Lessons tree based on lang
    Database-->>Service (Learning/History): Structured Tree Data
    Service (Learning/History)-->>LearningController: data
    LearningController->>CustomInterceptor: Lọc & Chuẩn hóa JSON
    CustomInterceptor-->>Client: { success: true, data: ILearningResponse[], timestamp }

    Note over Client,Database: 2. Lưu Tiến Độ Chatbot & Đánh Giá
    Client->>LearningController: POST /api/v1/progress/create/message <br/> { progressId, task, inputUser, responseAI, progressPercentage... }
    LearningController->>Service (Learning/History): createMessageHistories()
    Service (Learning/History)->>Database: Insert Progress Message Log
    Service (Learning/History)->>Database: Update lesson completion if progressPercentage >= 100%
    Database-->>Service (Learning/History): Entities
    Service (Learning/History)-->>LearningController: data success
    LearningController->>CustomInterceptor: Lọc & Chuẩn hóa JSON
    CustomInterceptor-->>Client: { success: true, data, timestamp }
```

---

## 4. Generic CRUD Flows (User, Profile, Survey, Device, Report, Feedback, Session, Clap)

Các APIs này có structure chuẩn RESTful, phục vụ cho việc Quản trị và Data cá nhân của user. 

```mermaid
sequenceDiagram
    autonumber
    participant Client
    participant Controller
    participant CustomInterceptor
    participant Service
    participant Database

    Note over Client,Database: Luồng Đọc Danh Sách Có Phân Trang (List GET)
    Client->>Controller: GET /api/v1/{module}?page=1&limit=10&sortBy=createdAt
    Controller->>Service: findAll({ page, limit, search, sortBy })
    Service->>Database: Apply filter & Join Query (if relations)
    Database-->>Service: items array, totalCount (And Meta)
    Service-->>Controller: { data: { items, meta } }
    Controller->>CustomInterceptor: Lọc & Chuẩn hóa JSON
    CustomInterceptor-->>Client: { success: true, data: { items, meta }, timestamp }

    Note over Client,Database: Luồng Đọc Detail (GET by ID)
    Client->>Controller: GET /api/v1/{module}/:id
    Controller->>Service: findOne(id)
    Service->>Database: Find by Primary Key
    Database-->>Service: Entity
    Service-->>Controller: { data: Entity }
    Controller->>CustomInterceptor: Lọc & Chuẩn hóa JSON
    CustomInterceptor-->>Client: { success: true, data: Entity, timestamp }

    Note over Client,Database: Luồng Ghi Dữ Liệu (POST / PATCH / DELETE)
    Client->>Controller: POST /api/v1/{module} <br/> { body }
    Controller->>Service: create({ body }) / update(id, { body })
    Service->>Database: Insert/Update/Soft Remove DB
    Database-->>Service: Mutated Entity
    Service-->>Controller: { data: Mutated Entity }
    Controller->>CustomInterceptor: Lọc & Chuẩn hóa JSON
    CustomInterceptor-->>Client: { success: true, data: Mutated Entity, timestamp }
```
