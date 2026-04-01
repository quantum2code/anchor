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
- User
- Document
- Tool
- MarkedSection
- `Details are yet to be added, fill up the section with relevant data model details`

## Flow
- user opens a pdf -> marks a particular section -> a tool bar/pill pops up -> a tool is selected -> a session init -> tool window pops up in floating mode -> user uses the tool -> performs a ok action -> data is sent and saved into the server -> closes the tool -> session ends