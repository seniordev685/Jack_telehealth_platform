import { Suspense } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { FileText, Download, Eye, Search, Upload, File, FileImage, FilePlus } from 'lucide-react'

const documents = [
  {
    id: 1,
    name: 'Treatment Plan Summary',
    type: 'PDF',
    date: '2024-01-10',
    provider: 'Dr. Sarah Chen',
    category: 'Treatment',
    size: '245 KB',
  },
  {
    id: 2,
    name: 'Initial Assessment Report',
    type: 'PDF',
    date: '2024-01-05',
    provider: 'Dr. Sarah Chen',
    category: 'Assessment',
    size: '512 KB',
  },
  {
    id: 3,
    name: 'Insurance Pre-Authorization',
    type: 'PDF',
    date: '2024-01-03',
    provider: 'System Generated',
    category: 'Insurance',
    size: '128 KB',
  },
  {
    id: 4,
    name: 'Session Notes - January',
    type: 'PDF',
    date: '2024-01-15',
    provider: 'Dr. Sarah Chen',
    category: 'Notes',
    size: '89 KB',
  },
  {
    id: 5,
    name: 'Consent Form',
    type: 'PDF',
    date: '2023-12-20',
    provider: 'MindfulCare',
    category: 'Legal',
    size: '156 KB',
  },
  {
    id: 6,
    name: 'Lab Results',
    type: 'Image',
    date: '2024-01-08',
    provider: 'External Upload',
    category: 'Medical Records',
    size: '1.2 MB',
  },
]

const categoryColors: Record<string, string> = {
  Treatment: 'bg-primary/10 text-primary',
  Assessment: 'bg-blue-100 text-blue-700',
  Insurance: 'bg-amber-100 text-amber-700',
  Notes: 'bg-green-100 text-green-700',
  Legal: 'bg-purple-100 text-purple-700',
  'Medical Records': 'bg-rose-100 text-rose-700',
}

function DocumentsContent() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Documents</h1>
          <p className="text-muted-foreground">
            Access and manage your medical documents and records.
          </p>
        </div>
        <Button>
          <Upload className="mr-2 h-4 w-4" />
          Upload Document
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
                <FileText className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-2xl font-bold">{documents.length}</p>
                <p className="text-sm text-muted-foreground">Total Documents</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-green-100">
                <File className="h-5 w-5 text-green-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">3</p>
                <p className="text-sm text-muted-foreground">Treatment Plans</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-100">
                <FileImage className="h-5 w-5 text-amber-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">2</p>
                <p className="text-sm text-muted-foreground">Medical Records</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-purple-100">
                <FilePlus className="h-5 w-5 text-purple-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">1</p>
                <p className="text-sm text-muted-foreground">Pending Review</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>All Documents</CardTitle>
              <CardDescription>View and download your medical documents</CardDescription>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input placeholder="Search documents..." className="pl-9" />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {documents.map(doc => (
              <div
                key={doc.id}
                className="flex items-center justify-between rounded-lg border p-4 hover:bg-muted/50 transition-colors"
              >
                <div className="flex items-center gap-4">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted">
                    {doc.type === 'Image' ? (
                      <FileImage className="h-5 w-5 text-muted-foreground" />
                    ) : (
                      <FileText className="h-5 w-5 text-muted-foreground" />
                    )}
                  </div>
                  <div>
                    <p className="font-medium">{doc.name}</p>
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <span>{doc.provider}</span>
                      <span>•</span>
                      <span>{new Date(doc.date).toLocaleDateString()}</span>
                      <span>•</span>
                      <span>{doc.size}</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="secondary" className={categoryColors[doc.category]}>
                    {doc.category}
                  </Badge>
                  <Button variant="ghost" size="icon">
                    <Eye className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="icon">
                    <Download className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

export default function DocumentsPage() {
  return (
    <Suspense fallback={null}>
      <DocumentsContent />
    </Suspense>
  )
}
