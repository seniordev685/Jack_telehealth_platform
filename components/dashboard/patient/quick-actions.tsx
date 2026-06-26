import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Search, Calendar, MessageSquare } from 'lucide-react'
import Link from 'next/link'

const actions = [
  {
    label: 'Find a Provider',
    icon: Search,
    href: '/dashboard/patient/providers',
    variant: 'default' as const,
  },
  {
    label: 'Book Session',
    icon: Calendar,
    href: '/dashboard/patient/appointments',
    variant: 'outline' as const,
  },
  {
    label: 'Send Message',
    icon: MessageSquare,
    href: '/dashboard/patient/messages',
    variant: 'outline' as const,
  },
  // {
  //   label: "View Documents",
  //   icon: FileText,
  //   href: "/dashboard/patient/documents",
  //   variant: "outline" as const,
  // },
]

export function QuickActions() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-foreground">Quick Actions</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-2">
        {actions.map(action => (
          <Button
            key={action.label}
            variant={action.variant}
            className="w-full justify-start"
            asChild
          >
            <Link href={action.href}>
              <action.icon className="mr-2 h-4 w-4" />
              {action.label}
            </Link>
          </Button>
        ))}
      </CardContent>
    </Card>
  )
}
