# TA feedback and revision

Feedback supplied in this chat on November 22, 2026. The TA's name and feedback-session date were not provided.

The TA could open the submission, but uploading a photo failed with an undefined API base URL. They identified uploads as a core experience, described the design as too busy, and requested cleanup by Iteration 3. They awarded full points for the current submission. This is TA feedback; it does not stand in for a separate PM review.

## Changes

- Set the public caption API address in Vercel for Production, Preview, and Development, matching the original production deployment configuration.
- Added a build check that stops deployment when the photo API address is missing or invalid, plus regression coverage for the upload request and the signed-in user's JWT.
- Replaced the patterned blue background, multicolor card stripes, thick outlines, repeated card logos, and hard shadows with a quiet light surface, restrained blue actions, and thin borders.
- Made photo upload the primary action on Create, added a short explanation, and renamed the supporting tabs to Photo collection and Your photos.
- Kept search, Home/Create/Your saved navigation, voting, saved captions, animations, and the fixed light theme.

## Verification before deployment

- 79 automated tests passed.
- Targeted ESLint checks passed.
- `npm run build` passed, including the photo API configuration check.

## Next TA demonstration

Upload a fresh image, wait for captions, save one, and reopen it from Your saved. Also demonstrate remembered-word search and the simpler desktop and mobile layouts. Ask whether the upload instructions and result behavior are clear, and record the TA's actual response after the session.

## Live upload verification

The deployment no longer fails with an undefined API address. A real file selected through the live Upload Photo button reaches `https://api.crackd.ai/pipeline/generate-presigned-url`, but that service returns HTTP 401, `Invalid authorization token`, before issuing an upload URL. No image bytes were uploaded and no captions were generated in this check. The hosted API does not accept this project's current Supabase login.

`COURSE_SETUP.md` identifies the caption API as a separate service absent from this frontend archive. The data package's `REPOSITORIES.md` also warns that a hosted API for a different Supabase project may reject the restored project's JWT. Completing uploads therefore needs the course-approved development API or backend configured for this Supabase project. The student has been asked for that service URL or repository; this remains an unresolved integration dependency, not a completed upload fix.

The cleaned gallery was checked at desktop and 390-pixel mobile widths, with no horizontal overflow. A remembered-word search for `butler` still returned 82 results. Light mode remains fixed.
