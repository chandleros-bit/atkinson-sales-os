// Tags Sales OS adds in FollowUpBoss to start one of the LO's own plans there
// (a FUB automation: "tag added" -> start the plan). The FUB account is shared
// and other people's automations run on tags too, so crm-action's add_tag
// takes only the tags listed here. Pure (no Deno imports) so Vitest and the
// browser can use it.
export const JUST_CLOSED_TAG = 'CA Just Closed'
export const PLAN_TAGS = [JUST_CLOSED_TAG]

const norm = (t) => String(t ?? '').trim().toLowerCase()
export const isPlanTag = (tag) => PLAN_TAGS.includes(tag)

// The full tag list to PUT (PUT /people replaces the whole list), or null when
// the person already has the tag.
export function withPlanTag(tags, tag) {
  if (!isPlanTag(tag)) throw new Error(`Unknown tag: ${tag}`)
  const have = Array.isArray(tags) ? tags : []
  return have.some((t) => norm(t) === norm(tag)) ? null : [...have, tag]
}
