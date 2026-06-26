'use client'

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { ClipboardList, Brain, Target, TrendingUp, Clock } from 'lucide-react'

const plannedFeatures = [
  {
    icon: Brain,
    title: 'AI-Assisted Goal Setting',
    description:
      'Generate personalized treatment goals from session history and patient-reported outcomes using Gemini AI.',
  },
  {
    icon: Target,
    title: 'Progress Tracking',
    description:
      'Visualize patient progress toward treatment goals over time with automated milestone detection.',
  },
  {
    icon: TrendingUp,
    title: 'Outcome Measurement',
    description:
      'Integrate standardized assessment tools (PHQ-9, GAD-7, PCL-5) to track clinical outcomes across sessions.',
  },
  {
    icon: ClipboardList,
    title: 'Collaborative Care Plans',
    description:
      'Build structured treatment plans that can be shared with patients and collaborating clinicians.',
  },
]

export default function TreatmentPlanningPage() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <h1 className="text-2xl font-bold text-foreground">Treatment Planning</h1>
            <Badge
              variant="secondary"
              className="bg-amber-100 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400"
            >
              Coming Soon
            </Badge>
          </div>
          <p className="text-muted-foreground">
            AI-assisted treatment planning tools are in development and will be available soon.
          </p>
        </div>
      </div>

      {/* Hero card */}
      <Card className="border-dashed">
        <CardContent className="py-16 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary/10 mx-auto mb-4">
            <ClipboardList className="h-8 w-8 text-primary" />
          </div>
          <h2 className="text-xl font-semibold mb-2">In Development</h2>
          <p className="text-muted-foreground max-w-md mx-auto text-sm">
            We are working with our clinical team to build HIPAA-compliant AI-assisted treatment
            planning tools. This feature will be available once validated by our psychologist
            advisory team.
          </p>
          <div className="flex items-center justify-center gap-2 mt-4 text-sm text-muted-foreground">
            <Clock className="h-4 w-4" />
            <span>Expected: Q3 2026</span>
          </div>
        </CardContent>
      </Card>

      {/* Planned features preview */}
      <div>
        <h2 className="text-lg font-semibold mb-4">What's Coming</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {plannedFeatures.map(feature => (
            <Card key={feature.title} className="opacity-75">
              <CardHeader className="pb-2">
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-muted">
                    <feature.icon className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <CardTitle className="text-sm">{feature.title}</CardTitle>
                </div>
              </CardHeader>
              <CardContent>
                <CardDescription className="text-xs leading-relaxed">
                  {feature.description}
                </CardDescription>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </div>
  )
}
