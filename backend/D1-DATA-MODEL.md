# JARVIS D1 data layer

Migration `migrations/0001_init.sql` creates the first durable data model:

- users and revocable sessions (only a SHA-256 token hash is stored)
- user-owned projects, memories, and tasks
- foreign-key ownership boundaries and query indexes
- soft deletion for memories and tasks

## Apply manually after review

1. Create a D1 database in the intended Cloudflare account.
2. Add a `DB` binding to the Worker named `jarvis-ai-backend`.
3. Add the database ID to Wrangler configuration.
4. Review the SQL, then apply with `npx wrangler d1 migrations apply JARVIS_MEMORY --remote`.

Do not run the migration until the target account and database have been verified. The migration file is source code only; it has not been applied to any live database.

## Security boundary

All records are designed to be scoped by `user_id`. API routes must derive that ID from a verified server-side session, never trust a user_id sent in a request body. The schema alone does not implement authentication or authorization.
