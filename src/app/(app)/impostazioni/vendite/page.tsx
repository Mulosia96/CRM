import { permanentRedirect } from 'next/navigation'

// Moved out of the settings in tappa 10 (Task 1): the old address still works.
export default function Moved() {
  permanentRedirect('/trattative/impostazioni')
}
