'use client'

import { memo } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { ArrowRight, Loader2 } from 'lucide-react'
import Link from 'next/link'
import { useDashboardData } from '@/lib/contexts/dashboard-data'

const RecentMessagesComponent = () => {
  const { recentMessages, loading } = useDashboardData()

  if (loading) {
    return (
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-foreground">Recent Messages</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader className="flex flex-col sm:flex-row gap-2 sm:items-center sm:justify-between">
        <CardTitle className="text-foreground">Recent Messages</CardTitle>
        <Button variant="ghost" size="sm" asChild className="w-fit">
          <Link href="/dashboard/patient/messages">
            View all
            <ArrowRight className="ml-1 h-4 w-4" />
          </Link>
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        {recentMessages.length === 0 ? (
          <p className="text-muted-foreground text-center py-4">No messages yet</p>
        ) : (
          recentMessages.map(message => (
            <Link
              key={message.id}
              href="/dashboard/patient/messages"
              className="flex items-start gap-3 p-3 rounded-lg hover:bg-muted/50 transition-colors"
            >
              <Avatar className="h-10 w-10">
                <AvatarImage src={message.avatar || '/placeholder.svg'} alt={message.from} />
                <AvatarFallback>{message.from.charAt(0)}</AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <p
                    className={`text-sm font-medium truncate ${message.unread ? 'text-foreground' : 'text-muted-foreground'}`}
                  >
                    {message.from}
                  </p>
                  <span className="text-xs text-muted-foreground whitespace-nowrap">
                    {message.time}
                  </span>
                </div>
                <p
                  className={`text-sm truncate ${message.unread ? 'text-foreground' : 'text-muted-foreground'}`}
                >
                  {message.preview}
                </p>
              </div>
              {message.unread && <div className="h-2 w-2 rounded-full bg-primary mt-2"></div>}
            </Link>
          ))
        )}
      </CardContent>
    </Card>
  )
}

export const RecentMessages = memo(RecentMessagesComponent)
