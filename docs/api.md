# API

Other programs can read the list and change it over HTTP. All answers are JSON.

## Access

Create an API key in the settings and send it with every request:

```sh
curl -H "Authorization: Bearer rrs_…" https://spotter.example.com/api/summary
```

A key allows either "Read" or "Read and write". Login, password, API keys and notifications can only be changed in the browser, never with a key. A key in the address (`?key=…`) is not accepted.

## Read

| Request | Answer |
|---|---|
| `GET /api/summary` | `{ "monitoring": 42, "updates": 3 }`: all repos, and those with new releases |
| `GET /api/state` | everything the start page shows: repos with their latest release, groups, state of the check |
| `GET /api/repos/{id}/releases` | the stored releases of a repo with their release notes, newest first |
| `GET /api/export` | the list in the format of the import |
| `GET /api/events` | the state as [Server-Sent Events](https://developer.mozilla.org/docs/Web/API/Server-sent_events), again after every change |

`GET /api/health` answers `{ "ok": true }` without a key.

## Read and write

| Request | Body | What it does |
|---|---|---|
| `POST /api/repos` | `{ "repos": ["https://github.com/owner/repo"] }` | adds repos; entries as in the [JSON file](../README.md#a-list-as-json-file) |
| `PATCH /api/repos/{id}` | `{ "groups": ["Homelab"], "kinds": ["stable"] }` | sets groups and own kinds; `"kinds": null` follows the setting for all repos |
| `DELETE /api/repos/{id}` | | removes a repo |
| `POST /api/check` | | checks all repos now |
| `POST /api/seen` | `{ "repos": [1, 2] }` | marks repos as seen, without `repos` all of them; the answer undoes it when sent as `repos` to `POST /api/seen/undo` |
| `POST /api/groups` | `{ "name": "Homelab" }` | creates a group |
| `PATCH /api/groups/{id}` | `{ "name": "Network" }` | renames a group |
| `DELETE /api/groups/{id}` | | deletes a group, its repos stay |
| `POST /api/groups/{id}/repos` | `{ "repo": 1, "inside": true }` | puts a repo into a group, or takes it out with `false` |
| `PATCH /api/settings` | `{ "interval": 60, "kinds": ["stable"] }` | time between checks in minutes (30, 60, 180, 360, 720, 1440), kinds for all repos |

## Errors

An error has a status of 400 or higher and names its reason:

```json
{ "code": "notAllowed", "error": "This API key does not allow that." }
```

## Tile in Homepage

The numbers fit the [Custom API widget](https://gethomepage.dev/widgets/services/customapi/) of Homepage:

```yaml
- Repo Release Spotter:
    href: https://spotter.example.com
    widget:
      type: customapi
      url: http://repo-release-spotter:3000/api/summary
      headers:
        Authorization: Bearer {{HOMEPAGE_VAR_SPOTTER_KEY}}
      mappings:
        - field: monitoring
          label: Monitoring
          format: number
        - field: updates
          label: Updates
          format: number
```
