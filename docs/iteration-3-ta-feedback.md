# TA feedback and revision

Feedback supplied in this chat on November 22, 2026. The TA's name and feedback-session date were not provided.

The TA could open the submission, but uploading a photo failed with an undefined API base URL. They identified uploads as a core experience, described the design as too busy, and requested cleanup by Iteration 3. They awarded full points for the current submission. This is TA feedback; it does not stand in for a separate PM review.

## Changes

- Replaced the incompatible hosted caption API with authenticated `/api/pipeline` endpoints in this app. Uploads use private Supabase Storage and caption generation uses the student's server-only OpenAI key.
- Added a build check that stops deployment when the photo API address is missing or invalid, plus regression coverage for the upload request and the signed-in user's JWT.
- Replaced the patterned blue background, multicolor card stripes, thick outlines, repeated card logos, and hard shadows with a quiet light surface, restrained blue actions, and thin borders.
- Made photo upload the primary action on Create, added a short explanation, and renamed the supporting tabs to Photo collection and Your photos.
- Kept search, Home/Create/Your saved navigation, voting, saved captions, animations, and the fixed light theme.

## Verification before deployment

- 87 automated tests passed, including private photo URL handling, authentication, owner-scoped upload paths, background job acceptance, idempotency, and publication permissions.
- Targeted ESLint checks passed.
- `npm run build` passed, including the photo API configuration check.

## Next TA demonstration

Upload a fresh image, wait for captions, save one, and reopen it from Your saved. Also demonstrate remembered-word search and the simpler desktop and mobile layouts. Ask whether the upload instructions and result behavior are clear, and record the TA's actual response after the session.

## Integration findings

The original hosted API returned HTTP 401, `Invalid authorization token`, for this project's Supabase login. `COURSE_SETUP.md` confirms that the caption API is separate from the frontend archive. The student supplied their own OpenAI key directly in Vercel, enabling a service in this app that uses the same Supabase project as the website. No service-role key is used.

Photos remain private and are served using signed read URLs. Jobs survive navigation, enforce an owner-scoped idempotency key, and retain a quota record when a photo is deleted. Each account can start 20 caption requests per rolling 24 hours. Database rows are changed using that user's verified JWT; existing cascade behavior removes related captions when a photo is deleted.

The cleaned gallery was checked at desktop and 390-pixel mobile widths, with no horizontal overflow. A remembered-word search for `butler` still returned 82 results. Light mode remains fixed. At the student's additional request, the visible gallery title and Search button were removed; Enter submits the search.
