// A new Front Desk widget starts with a name (Chris 11 Dec 2026: "They shouldn't have to type it"):
// "Front Desk - KHB Electric", the business the widget belongs to. The owner can still change it.
export function defaultWidgetName(business: string | null | undefined): string {
  const name = (business ?? '').replace(/\s+/g, ' ').trim();
  return name ? `Front Desk - ${name}`.slice(0, 191) : 'Front Desk';
}
