'use client';

import {createBrowserClient} from '@supabase/ssr';
import {useRouter} from 'next/navigation';
import {useEffect} from 'react';
import type {Profile} from '../lib/model';

export function LiveUpdates({profile}:{profile:Profile}) {
  const router = useRouter();
  const {id,role,department_id} = profile;
  useEffect(()=>{
    const client = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
    let refreshTimer:ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(()=>router.refresh(),180);
    };
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    const ticketFilter = role === 'requester' ? 'creator_id=eq.'+id : 'department_id=eq.'+department_id;
    const channel = client.channel('tickets-dashboard-'+id)
      .on('postgres_changes',{event:'UPDATE',schema:'public',table:'profiles',filter:'id=eq.'+id},refresh);
    if (role !== 'admin') channel.on('postgres_changes',{event:'*',schema:'public',table:'tickets',filter:ticketFilter},refresh);
    if (role === 'requester') channel.on('postgres_changes',{event:'*',schema:'public',table:'notifications',filter:'recipient_id=eq.'+id},refresh);
    if (role === 'manager') channel.on('postgres_changes',{event:'*',schema:'public',table:'kpi_scores',filter:'department_id=eq.'+department_id},refresh);
    channel.subscribe(status=>{if (status === 'SUBSCRIBED') refresh();});
    // A claimed ticket may no longer be visible under RLS to other handlers.
    const poll = setInterval(onVisible,30000);
    document.addEventListener('visibilitychange',onVisible);
    window.addEventListener('online',refresh);
    return ()=>{
      clearTimeout(refreshTimer);
      clearInterval(poll);
      document.removeEventListener('visibilitychange',onVisible);
      window.removeEventListener('online',refresh);
      void client.removeChannel(channel);
    };
  },[router,id,role,department_id]);
  return null;
}
