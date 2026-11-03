// Q-012A: account and organisation scope for organisation screens.
// A screen keyed with these is remounted in the same render when the account or organisation changes, so no local form text,
// selection, message or pending response of the previous account or organisation can reach the new one (a pending response
// resolves into the unmounted instance and is dropped). Server data is separately keyed by account|organisation|path in useGet.
export const accountKey = (ctx) => (ctx && ctx.user && ctx.user.id != null ? String(ctx.user.id) : "guest");
export const scopeOf = (ctx, space) => `${accountKey(ctx)}|${space ? space.code : ""}`;
// For a body rendered inside an organisation Frame ({ space, ctx, go }).
export const scoped = (Body) => function Scoped(p) { return <Body key={scopeOf(p.ctx, p.space)} {...p} />; };
// For an account-level screen that has no organisation ({ ctx, ... }).
export const accountScoped = (Body) => function AccountScoped(p) { return <Body key={accountKey(p.ctx)} {...p} />; };
