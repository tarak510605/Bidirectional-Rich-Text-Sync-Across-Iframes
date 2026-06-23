# Bidirectional Rich Text Sync Across Iframes

Production-quality engineering assessment submission demonstrating isolated iframe editors synchronized through a host-page `window.postMessage` broker.

## Project Overview

This app renders two identical rich text editors inside separate iframes. A user can type, select text, apply **Bold**, *Italic*, or ~~Strikethrough~~ formatting, and see the paired editor update immediately. The iframe documents never read from or write to each other's DOM; all communication flows through the host page.

## Architecture

- `index.html` renders the host shell, both iframes, the sync status, and the activity log.
- `host.js` registers iframe windows, validates message origins, identifies the source frame, and relays messages to the opposite iframe.
- `editor.html` renders an isolated editor document used by both frames.
- `editor.js` owns editor commands, toolbar active state, text synchronization, remote update handling, and loop prevention.
- `styles.css` provides the responsive, polished host and editor UI.

## Message Flow Diagram

```mermaid
sequenceDiagram
    participant A as Frame A editor.html
    participant H as Host index.html
    participant B as Frame B editor.html

    A->>H: FORMAT_SYNC { action, html }
    H->>H: Validate origin and source iframe
    H->>B: Relay FORMAT_SYNC payload
    B->>B: Apply HTML with sync flag enabled

    B->>H: FORMAT_SYNC { action, html }
    H->>H: Validate origin and source iframe
    H->>A: Relay FORMAT_SYNC payload
    A->>A: Apply HTML with sync flag enabled
```

## Message Payload

Formatting messages follow the required payload shape:

```js
{
  type: "FORMAT_SYNC",
  action: "bold" | "italic" | "strikeThrough",
  html: "<p>Formatted content</p>"
}
```

The same `FORMAT_SYNC` envelope is also used for bonus synchronization actions: `input`, `undo`, and `redo`. The host relays the payload without adding extra fields.

## Setup Instructions

1. Open this folder in VS Code.
2. Start the VS Code Live Server extension from `index.html`.
3. Use either iframe editor. Select text and click **B**, *I*, or ~~S~~ to verify bidirectional synchronization.

No package installation, build step, or external dependency is required.

## Features Implemented

- Host page acts as the only broker.
- Bidirectional flow: Frame A → Host → Frame B and Frame B → Host → Frame A.
- Iframes do not access each other's DOM.
- All synchronization uses `window.postMessage`.
- Contenteditable editor in each iframe.
- Bold, Italic, and Strikethrough formatting.
- Required `FORMAT_SYNC` message structure for formatting actions.
- Reliable loop prevention with `isApplyingRemoteUpdate`.
- Origin and source-window validation.
- Responsive, professional interface.
- Toolbar active states based on the current cursor selection.
- Visual sync indicators in the host and each editor.
- Timestamped host activity log for all sync events.
- Brief highlight for synchronized remote changes.

## Bonus Features Implemented

- Real-time text input synchronization with a short debounce.
- Undo and redo command synchronization.
- Cursor preservation using serialized text offsets before remote HTML replacement.
- Remote-change highlight animation.

## Security Considerations

- The host accepts messages only from the current page origin.
- The host verifies that the message source is one of the two registered iframe windows.
- Each iframe accepts messages only from its parent host and the current origin.
- Remote HTML is sanitized before being applied to the editor.
- Script-bearing elements, embedded documents, inline event handlers, and `javascript:` links are stripped from synchronized content.

## Notes

`document.execCommand` is used intentionally because it provides a simple dependency-free rich text editing API that works well for this assessment and runs directly in Live Server. A larger production editor could swap this layer for a dedicated editing engine while keeping the same host-broker messaging architecture.
