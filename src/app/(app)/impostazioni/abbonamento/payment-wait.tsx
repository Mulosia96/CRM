'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { paymentState } from '@/features/billing/actions'

/** Back from Stripe: waits for the webhook, then says thanks (plan tappa 8, Task 3, Step 4). */
export function PaymentWait() {
  const router = useRouter()
  const [state, setState] = useState<{ paid: boolean; label: string }>({ paid: false, label: 'Pagamento in corso…' })
  const [late, setLate] = useState(false)
  useEffect(() => {
    let stop = false
    let tries = 0
    async function check() {
      const r = await paymentState()
      if (stop) return
      if (r.ok) setState(r.data)
      if (r.ok && r.data.paid) return router.refresh()
      if (++tries >= 20) return setLate(true)
      setTimeout(check, 3000)
    }
    void check()
    return () => {
      stop = true
    }
  }, [router])
  return (
    <p role="status" className="rounded-xl border bg-card p-3 text-sm font-medium">
      {state.label}
      {late && !state.paid && <span className="block font-normal text-muted-foreground">Ci vuole più del solito: ricarica la pagina tra qualche minuto.</span>}
    </p>
  )
}
