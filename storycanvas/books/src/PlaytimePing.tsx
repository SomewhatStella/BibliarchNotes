'use client';
import {useEffect} from 'react';
import {usePathname} from 'next/navigation';
import {sharedAuth} from './shared-auth';
import {startPlaytime} from './playtime';

export default function PlaytimePing(){
 const path=usePathname();
 const section=path==='/'?'home':/^\/books(?:\/|$)/.test(path)?'books':null;
 useEffect(()=>section?startPlaytime(sharedAuth,section):undefined,[section]);
 return null;
}
