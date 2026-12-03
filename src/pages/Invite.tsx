import { useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../api'
import { keys } from '../api/hooks'
import { Button, Card, ErrorBox, Page, Spinner } from '../components/ui'

export function Invite() {
  const { token = '' } = useParams()
  const nav = useNavigate()
  const qc = useQueryClient()
  const { data, isLoading, error } = useQuery({ queryKey: ['invite', token], queryFn: () => api.getInvite(token) })
  const join = useMutation({
    mutationFn: () => api.joinGroup(token),
    onSuccess: (id) => { qc.invalidateQueries({ queryKey: keys.groups }); nav(`/group/${id}`, { replace: true }) },
  })
  return (
    <Page title="Einladung" back="/">
      {isLoading && <Spinner />}
      <ErrorBox error={error} />
      {data === null && <Card><p>Dieser Einladungslink ist ungültig oder wurde erneuert. Frag nach einem neuen Link.</p></Card>}
      {data && (
        <Card className="space-y-4 text-center">
          <p className="text-stone-600">Du wurdest eingeladen in</p>
          <p className="text-2xl font-bold">{data.name}</p>
          <p className="text-sm text-stone-500">{data.member_count} Mitglied{data.member_count === 1 ? '' : 'er'}</p>
          {data.already_member
            ? <Button className="w-full" onClick={() => nav(`/group/${data.group_id}`, { replace: true })}>Zur Gruppe</Button>
            : <Button className="w-full" busy={join.isPending} onClick={() => join.mutate()}>Beitreten</Button>}
          <ErrorBox error={join.error} />
        </Card>
      )}
    </Page>
  )
}
