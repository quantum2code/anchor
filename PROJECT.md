# Anchor: a tool for ad-hoc research
## Scope
- user can load pdf, doc files directly inside the app
- user can hightlight / mark segments of interest
- user can initiate specific tools with the context marked or highlighted
- marking can be done in more than single way, the text selection, box selection-screenshot
- Tools include, AI chat, text note, doodle-board area
- this tools can be floaty or anchored to the side-panel
- the app with save the highlighted area info and related tool/s data/history

## Stack
- Frontend: Tanstack-React
- Backend: Hono
- DB: Turso sql-lite
- AI-provider: ai-sdk/groq

## Data Model
- `Note:` auth-related user/session/account tables already exist in `packages/db/src/schema/auth.ts`. The domain model below extends that base.

- User
  - `id`: string, primary key
  - `name`: string
  - `email`: string, unique
  - `image`: string?, profile image
  - `createdAt`, `updatedAt`
  - Relations:
  - one user has many projects
  - one user has many tool sessions
  - one user has many notes / doodles

- Project
  - `id`: string, primary key
  - `userId`: string, foreign key -> User
  - `name`: string
  - `description`: text?
  - `status`: enum(`active`, `archived`)
  - `mainDocumentId`: string?, foreign key -> Document
  - `createdAt`, `updatedAt`
  - Relations:
  - one project belongs to one user
  - one project has one main document
  - one project can have many documents
  - one project can have many tool sessions, notes, and doodles through its documents

- Document
  - `id`: string, primary key
  - `projectId`: string, foreign key -> Project
  - `userId`: string, foreign key -> User
  - `title`: string
  - `sourceType`: enum(`pdf`, `doc`, `docx`, `image`, `text`)
  - `storageKey`: string, object/file reference
  - `mimeType`: string
  - `fileSize`: number
  - `pageCount`: number?
  - `status`: enum(`uploading`, `ready`, `failed`, `archived`)
  - `createdAt`, `updatedAt`
  - Relations:
  - one document belongs to one project
  - one document has many marked sections
  - one document has many tool sessions

- MarkedSection
  - `id`: string, primary key
  - `documentId`: string, foreign key -> Document
  - `userId`: string, foreign key -> User
  - `selectionType`: enum(`text`, `area`, `screenshot`)
  - `label`: string?, optional user label
  - `color`: string?, highlight color/token
  - `pageNumber`: number?
  - `textQuote`: string?, exact selected text for quick preview
  - `textStartOffset`: number?, for text selections
  - `textEndOffset`: number?, for text selections
  - `rectX`, `rectY`, `rectWidth`, `rectHeight`: number?, for area/screenshot selections
  - `snapshotAssetKey`: string?, stored image reference for screenshot selections
  - `anchorData`: json, viewer-specific selector payload needed to relocate the mark later
  - `createdAt`, `updatedAt`
  - Relations:
  - one marked section can have many tool sessions
  - one marked section can have many notes or doodles attached over time

- Tool
  - `id`: string, primary key
  - `key`: enum(`ai_chat`, `text_note`, `doodle_board`)
  - `name`: string
  - `description`: string?
  - `icon`: string?
  - `supportsFloating`: boolean
  - `supportsSidePanel`: boolean
  - `isActive`: boolean
  - `config`: json, default behavior/settings

- ToolSession
  - `id`: string, primary key
  - `toolId`: string, foreign key -> Tool
  - `userId`: string, foreign key -> User
  - `projectId`: string, foreign key -> Project
  - `documentId`: string, foreign key -> Document
  - `markedSectionId`: string?, foreign key -> MarkedSection
  - `placementMode`: enum(`floating`, `side_panel`)
  - `status`: enum(`active`, `completed`, `cancelled`)
  - `startedAt`: datetime
  - `endedAt`: datetime?
  - `lastActivityAt`: datetime?
  - `contextSnapshot`: json, frozen context sent to the tool at session start
  - `resultSummary`: string?, optional saved outcome
  - `createdAt`, `updatedAt`
  - Relations:
  - one tool session has many messages, notes, or strokes depending on tool type

- ChatMessage
  - `id`: string, primary key
  - `toolSessionId`: string, foreign key -> ToolSession
  - `role`: enum(`user`, `assistant`, `system`)
  - `content`: text
  - `model`: string?, model/provider used
  - `tokenUsage`: json?, optional usage metadata
  - `createdAt`

- Note
  - `id`: string, primary key
  - `toolSessionId`: string, foreign key -> ToolSession
  - `projectId`: string, foreign key -> Project
  - `documentId`: string, foreign key -> Document
  - `markedSectionId`: string?, foreign key -> MarkedSection
  - `userId`: string, foreign key -> User
  - `title`: string?
  - `content`: text
  - `format`: enum(`plain_text`, `markdown`)
  - `createdAt`, `updatedAt`

- DoodleBoard
  - `id`: string, primary key
  - `toolSessionId`: string, foreign key -> ToolSession
  - `projectId`: string, foreign key -> Project
  - `documentId`: string, foreign key -> Document
  - `markedSectionId`: string?, foreign key -> MarkedSection
  - `userId`: string, foreign key -> User
  - `boardState`: json, serialized drawing data
  - `previewAssetKey`: string?, preview image for quick listing
  - `createdAt`, `updatedAt`

- Essential design rules
  - `User` comes from Better Auth; do not duplicate profile/auth concerns in product tables.
  - `Project` is the top-level research container; it groups the main document and all derived work.
  - `Document` is the main content object inside a project; every mark and tool interaction should be traceable back to it.
  - `MarkedSection` stores both human-readable context (`textQuote`) and machine-relocatable context (`anchorData`).
  - `Tool` is mostly static metadata; `ToolSession` is the runtime record of actual usage.
  - Tool outputs should live in dedicated tables (`ChatMessage`, `Note`, `DoodleBoard`) instead of one overloaded generic blob table.
  - `mainDocumentId` on `Project` should point to the primary file the research revolves around, while still allowing extra supporting documents later.
  - Keep nullable foreign keys where a tool can be launched from the whole document, not only from a marked section.

## Flow
- user opens a pdf -> marks a particular section -> a tool bar/pill pops up -> a tool is selected -> a session init -> tool window pops up in floating mode -> user uses the tool -> performs a ok action -> data is sent and saved into the server -> closes the tool -> session ends
