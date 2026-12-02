import { Check, ChevronDown } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '../ui/avatar';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { useAuth } from '../../contexts/AuthContext';
import { avatarColor } from './AssigneeControl';
import { accountInitials } from '../../utils/leadsQuickSwitch';
import type { StaffAccount } from '../../services/leadsAPI';

// Leads staff switch (Chris 2 Dec 2026, replaces the 14 Nov admin-accounts quick switch): far right of the OPEN / CLOSED
// row. The account's own leads ("all", its name) or one External (salesperson) account's — the leads that person owns or
// is working. It filters this list in place; it never switches account (other businesses: the top menu).

const ITEM = 'flex items-center gap-2.5 rounded-md px-2 py-2 text-sm text-gray-900 cursor-pointer focus:bg-gray-100 data-[highlighted]:bg-gray-100';

type Person = { name: string; image: string | null; color: string | null };

function AccountAvatar({ who }: { who: Person }) {
  return (
    <Avatar className="h-7 w-7 shrink-0">
      {who.image && <AvatarImage src={who.image} alt="" className="object-cover" />}
      <AvatarFallback className="text-[12px] font-semibold text-white" style={{ backgroundColor: who.color ? avatarColor(who.color) : '#6B7280' }}>
        {accountInitials(who.name)}
      </AvatarFallback>
    </Avatar>
  );
}

export default function LeadsStaffSwitch({ accounts, value, onChange }: {
  accounts: StaffAccount[];
  value: number | null;
  onChange: (id: number | null) => void;
}) {
  const { user } = useAuth() as any;
  if (!accounts.length) return null;

  const me: Person = { name: user?.name || user?.email || 'All leads', image: user?.profile_image || user?.avatar || null, color: user?.profile_color || null };
  const toPerson = (a: StaffAccount): Person => ({ name: a.name || 'Account', image: a.profile_image, color: a.profile_color });
  const picked = value != null ? accounts.find((a) => a.id === value) : undefined;
  const shown = picked ? toPerson(picked) : me;

  const row = (key: string, who: Person, selected: boolean, pick: () => void) => (
    <DropdownMenuItem key={key} className={`${ITEM} ${selected ? 'bg-gray-100 font-semibold' : ''}`} onSelect={pick} aria-current={selected ? 'true' : undefined}>
      <AccountAvatar who={who} />
      <span className="flex-1 min-w-0 truncate">{who.name}</span>
      {selected && <Check className="h-4 w-4 text-gray-700" aria-hidden />}
    </DropdownMenuItem>
  );

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label={`Showing ${shown.name} leads. Change`}
          className="relative shrink-0 mb-1.5 inline-flex items-center gap-2 h-9 rounded-full border border-gray-200 bg-white pl-1 pr-1 sm:pr-3 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-400">
          <AccountAvatar who={shown} />
          <span className="hidden sm:inline max-w-[160px] truncate text-sm font-medium text-gray-900">{shown.name}</span>
          <ChevronDown className="hidden sm:block h-4 w-4 text-gray-500" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      {/* Solid white and above the table (the kit's bg-popover has no colour here: the rows showed through, Chris 2 Dec). */}
      <DropdownMenuContent align="end" sideOffset={6} className="z-[10003] w-[min(280px,calc(100vw-32px))] p-1.5 bg-white border border-gray-200 shadow-lg rounded-xl">
        {row('all', me, value == null, () => onChange(null))}
        <div className="px-2 pt-2 pb-1 text-xs font-medium text-gray-500">External</div>
        {accounts.map((a) => row(String(a.id), toPerson(a), a.id === value, () => onChange(a.id)))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
