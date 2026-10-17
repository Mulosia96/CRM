'use client'

import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { switchAccount } from '@/features/accounts/actions'

export function AccountSwitcher({ accounts, currentAccountId }: { accounts: { id: string; name: string }[]; currentAccountId: string }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  return (
    <Select
      value={currentAccountId}
      disabled={pending}
      onValueChange={id =>
        id &&
        startTransition(async () => {
          const r = await switchAccount(id)
          // Go to the home page: the current page may show records of the previous account.
          if (r.ok) router.push('/inizio')
        })
      }
    >
      <SelectTrigger className="w-full" aria-label="Attività">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {accounts.map(a => (
          <SelectItem key={a.id} value={a.id}>
            {a.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
