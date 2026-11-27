'use client';
import {useEffect} from 'react';
import {sharedAuth} from './shared-auth';
import {startPlaytime} from './playtime';
/** Counts active time on Home and Books for signed-in people (see playtime.ts). */
export default function PlaytimePing(){
 useEffect(()=>startPlaytime(sharedAuth,'books'),[]);
 return null;
}
