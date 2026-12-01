'use client';
import { MessageCircle } from 'lucide-react';
import { trackClickEvent } from '@/lib/firestore/analytics';

// Nomor pengemudi tidak ikut dicatat; cukup id kontak untuk metrik Ojek.
export default function OjekChatLink({href,id,name,className}:{href:string;id:string;name:string;className?:string}) {
  return <a className={className} href={href} target="_blank" rel="noopener noreferrer"
    onClick={()=>void trackClickEvent('click_ojek',{ojekId:id,itemName:name})}>
    <MessageCircle size={20} aria-hidden/>Chat pengemudi
  </a>;
}
