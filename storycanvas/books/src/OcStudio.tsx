import {studio} from './workspaces';
export {studio};
export const studioDescription = 'Bibliarch Activities opens OC Studio, a browser app for original characters. Sign in with a free Bibliarch account to sync projects across devices. Build character profiles, map relationships, write fake chats and posts, and make printable paper toys.';
export const studioSchema = {
  '@type': 'WebApplication', '@id': 'https://bibliarch.com/oc-tools#app',
  name: 'Bibliarch OC Studio', url: 'https://bibliarch.com/oc-tools',
  applicationCategory: 'DesignApplication', operatingSystem: 'Any', browserRequirements: 'Requires JavaScript',
  offers: {'@type':'Offer',price:'0',priceCurrency:'USD'},
  description: studioDescription, image: 'https://bibliarch.com/oc-studio/share.png',
  featureList: ['Original character profiles', 'Relationship web', 'Fake chats', 'Fake posts', 'Printable paper toys', 'Character quizzes'],
};

const examples = [
  ['chats', 'Fake chats', 'Write the group chat in each character’s voice. Add photos and reactions, then save the conversation.'],
  ['relationships', 'Relationship web', 'Draw connections between portraits. Give each person their own side of the relationship.'],
  ['paper-dolls', 'Paper toys', 'Choose hair and clothes, draw the details and print a pattern to cut out and fold.'],
];

export function StudioExamples() {
  return <div className="oc-examples">
    {examples.map(([id,title,text])=><a key={id} href={studio+'#/studio/'+id}>
      <img src={'/tutorials/oc-'+id+'.jpg'} width="360" height="203" alt="" loading="lazy"/>
      <strong>{title}<span aria-hidden="true">↗</span></strong><span>{text}</span>
    </a>)}
  </div>;
}
