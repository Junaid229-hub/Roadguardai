# RoadGuard AI Security Specification

## Data Invariants
1. A report must have a valid `type`, `severity`, and `location`.
2. A report's `userId` must match the authenticated user during creation.
3. Once a report is created, its `userId`, `location`, and `type` are immutable.
4. Only specific status transitions are allowed (Pending -> In Progress -> Resolved).
5. Confidence scores must be between 0 and 100.

## The Dirty Dozen (Test Bloats)
1. Creating a report with a different `userId` than the authenticated one.
2. Modifying the `location` of an existing report.
3. Escalating a `Low` severity issue to `Critical` by a non-admin.
4. Setting a report's cost to -5000.
5. Injecting a 1MB string into the `locationName` field.
6. Changing the `type` from `Pothole` to `Garbage` after creation.
7. Deleting a report (only soft-deletes or admin deletes allowed).
8. Listing reports without being authenticated.
9. Creating a report with status `Resolved` bypassing the workflow.
10. Spoofing a confidence score of 150%.
11. Updating a report without being the owner or having an authority role.
12. Skipping the `In Progress` state directly to `Resolved` (if enforced).

## Security Strategy
- Public read access for authenticated citizens (to see issues around them).
- Create access for verified citizens.
- Update access for Authority (status only) and Citizens (description only).
- Default deny for everything else.
