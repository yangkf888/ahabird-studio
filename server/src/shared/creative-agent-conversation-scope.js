// Shared by the in-memory conversation window and scoped PostgreSQL lookups.
// Keep this grammar compatible with JavaScript RegExp and PostgreSQL ARE.
// Enumerate the original ECMAScript whitespace set. PostgreSQL's \s depends on
// locale; explicit members (without ranges) keep the existing JS semantics.
const whitespace = "\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"
export const CREATIVE_BRIEF_RESET_PATTERN = `^(?:请[${whitespace}]*)?(?:换(?:一)?个(?:商品|产品)|新(?:商品|产品|项目|创作)[：:]|重新开始(?:[：:，,。${whitespace}]|$))`
