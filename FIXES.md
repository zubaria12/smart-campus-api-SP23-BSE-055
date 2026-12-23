# Smart Campus API fixes

## Bug 1: Request model failed to load
- File: `src/models/ServiceRequest.js`
- Why it happened: A missing comma after `priority` made `status` a syntax error.
- Fix: Added the comma so Node can load both schema fields.

## Bug 2: Students could use administrator routes
- File: `src/middleware/auth.js`
- Why it happened: The role check assigned `'admin'` to the user, so the condition always passed.
- Fix: Compared the role with `===` and kept the 403 response for students.

## Bug 3: A student could read another student's request
- File: `src/routes/requests.js`
- Why it happened: The single-request GET handler returned any document it found by ID.
- Fix: Checked `isOwnerOrAdmin` before returning the request.

## Bug 4: Status updates could skip steps
- File: `src/utils/workflow.js`
- Why it happened: The old comparison accepted any later position in the status list.
- Fix: Required the target index to equal the current index plus one.

## Bug 5: Closed requests inflated open totals
- File: `src/routes/requests.js`, `src/utils/workflow.js`
- Why it happened: The aggregation excluded only `Resolved`, so it still counted `Closed`.
- Fix: Matched only `Submitted`, `Assigned` and `In Progress` before grouping by category.

## Bug 6: Account responses included password hashes
- File: `src/models/User.js`
- Why it happened: Registration, login and profile responses serialized the complete user document.
- Fix: Removed `password` from the JSON output while retaining the stored hash for login.

## Bug 7: Invalid input exposed server details
- File: `src/middleware/errorHandler.js`, `src/routes/requests.js`
- Why it happened: Invalid IDs could trigger a 500, and the error handler sent stack traces to the client.
- Fix: Rejected empty edits, mapped invalid values to 400 and returned only a safe message.

## Warning: Duplicate email index
- File: `src/models/User.js`
- Why it happened: The email field and a separate schema call both declared a unique index.
- Fix: Kept the field's `unique: true` setting and removed the duplicate call.
