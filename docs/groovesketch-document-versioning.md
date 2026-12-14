# GrooveSketch document format

The portable document discriminator is `groovesketch.document`. The current
portable document version is `1`.

## Compatibility policy

V1 is the first portable-document compatibility baseline. Readers explicitly
check the discriminator and dispatch by document version. Writers emit the
current document version. A supported older version may be migrated to the
current normalized representation when a real migration is required; no such
migration exists yet.

Unknown optional properties may be ignored when the document version permits
them. Existing V1 property meanings must not be silently redefined. Explicit
tracks and notes remain authoritative over generation provenance.

Compatibility is semantic, not byte-for-byte JSON formatting. Whitespace and
property ordering are not compatibility guarantees.

## What requires a new version

A new document version is required for incompatible semantic changes, including:

- changing the meaning of an existing field or value;
- changing track identity or authoritative track representation;
- changing note pitch or beat/timing semantics;
- making an optional semantic field incompatibly mandatory;
- replacing the current event model with one older readers would misinterpret.

V2 does not exist yet, so there is no V2 migration policy to apply.

## Out of scope

The V1 portable-document policy does not currently promise compatibility for
pre-V1 or runtime-specific data, including:

- `GenerationPackage` payloads;
- `ShareCodec` and share-code payloads;
- browser `localStorage` or `sessionStorage`;
- routing profiles;
- MIDI device profiles;
- internal Web application state.
