'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { completeOnboarding } from '@/features/accounts/actions'
import type { OnboardingAnswers } from '@/features/accounts/modules'

const SELLS_TO: { value: OnboardingAnswers['sellsTo']; label: string; hint: string }[] = [
  { value: 'people', label: 'Soprattutto a persone', hint: 'Per esempio una pizzeria, un negozio, un parrucchiere.' },
  { value: 'companies', label: 'Soprattutto ad aziende', hint: 'Per esempio un fornitore, un installatore, uno studio.' },
  { value: 'both', label: 'A tutti e due', hint: 'Clienti privati e aziende.' },
]

export function OnboardingWizard() {
  const router = useRouter()
  const [step, setStep] = useState(0)
  const [answers, setAnswers] = useState<OnboardingAnswers>({
    businessName: '',
    businessType: '',
    sellsTo: 'people',
    wantsLoyalty: false,
  })
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function finish() {
    setError(null)
    startTransition(async () => {
      const result = await completeOnboarding(answers)
      if (result.ok) router.push('/inizio')
      else setError(result.error)
    })
  }

  const steps = [
    {
      title: 'Come si chiama la tua attività?',
      body: (
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="businessName">Nome dell’attività</Label>
            <Input
              id="businessName"
              value={answers.businessName}
              onChange={e => setAnswers({ ...answers, businessName: e.target.value })}
              autoFocus
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="businessType">Che lavoro fate?</Label>
            <Input
              id="businessType"
              placeholder="Per esempio: pizzeria, idraulico, bottega di ceramiche"
              value={answers.businessType}
              onChange={e => setAnswers({ ...answers, businessType: e.target.value })}
            />
          </div>
        </div>
      ),
      canContinue: answers.businessName.trim().length > 0,
    },
    {
      title: 'A chi vendi?',
      body: (
        <RadioGroup
          value={answers.sellsTo}
          onValueChange={v => setAnswers({ ...answers, sellsTo: v as OnboardingAnswers['sellsTo'] })}
          className="space-y-3"
        >
          {SELLS_TO.map(o => (
            <Label key={o.value} htmlFor={`sells-${o.value}`} className="flex cursor-pointer items-start gap-3 rounded-md border p-3">
              <RadioGroupItem id={`sells-${o.value}`} value={o.value} className="mt-1" />
              <span>
                <span className="block font-medium">{o.label}</span>
                <span className="block text-sm font-normal text-muted-foreground">{o.hint}</span>
              </span>
            </Label>
          ))}
        </RadioGroup>
      ),
      canContinue: true,
    },
    {
      title: 'Vuoi una tessera fedeltà per i tuoi clienti?',
      body: (
        <RadioGroup
          value={answers.wantsLoyalty ? 'yes' : 'no'}
          onValueChange={v => setAnswers({ ...answers, wantsLoyalty: v === 'yes' })}
          className="space-y-3"
        >
          <Label htmlFor="loyalty-yes" className="flex cursor-pointer items-start gap-3 rounded-md border p-3">
            <RadioGroupItem id="loyalty-yes" value="yes" className="mt-1" />
            <span>
              <span className="block font-medium">Sì</span>
              <span className="block text-sm font-normal text-muted-foreground">Punti a ogni acquisto, premi e regalo di compleanno.</span>
            </span>
          </Label>
          <Label htmlFor="loyalty-no" className="flex cursor-pointer items-start gap-3 rounded-md border p-3">
            <RadioGroupItem id="loyalty-no" value="no" className="mt-1" />
            <span className="font-medium">No, per ora no</span>
          </Label>
        </RadioGroup>
      ),
      canContinue: true,
    },
  ]

  const current = steps[step]
  const last = step === steps.length - 1

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardDescription>
          Domanda {step + 1} di {steps.length} · potrai cambiare tutto dalle impostazioni
        </CardDescription>
        <CardTitle>{current.title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        {current.body}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-between gap-2">
          <Button variant="ghost" onClick={() => setStep(step - 1)} disabled={step === 0 || pending}>
            Indietro
          </Button>
          {last ? (
            <Button onClick={finish} disabled={pending}>
              {pending ? 'Preparo il CRM…' : 'Inizia'}
            </Button>
          ) : (
            <Button onClick={() => setStep(step + 1)} disabled={!current.canContinue}>
              Avanti
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
