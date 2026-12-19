import {studio} from './workspaces';
export {studio};
// Each entry links to a studio in the shipped app. The integration check compares
// these names and routes with the signed-in directory.
export const studioGroups = [
  {title: 'Make portraits, covers and paper crafts', tools: [
    ['face-bash', 'Face Bash', 'Combine facial features from your photos, reshape the face and save a portrait of your OC.'],
    ['covers', 'Cover maker', 'Layer portraits, paper dolls, text and decals on a book cover or a Notes board cover.'],
    ['paper-dolls', 'Paper toys', 'Choose hair and clothes for a little paper version of your character. Print the pattern, cut it out and fold it into a figure.'],
    ['printables', 'Printables', 'Put your character on a bookmark, sticker sheet, ID card or miniature book.'],
  ]},
  {title: 'Keep track of your cast', tools: [
    ['relationships', 'Relationship web', 'Draw a map with a label in each direction. One character can call it friendship while the other has a crush.'],
    ['family-tree', 'Family tree', 'Trace generations of parents, children, partners, adoptions and stepfamilies.'],
    ['scale-chart', 'Scale chart', 'Compare heights side by side and see how your cast measures up against a doorway.'],
    ['timeline', 'Timeline & calendar', 'Plot story events, birthdays and holidays, then check how old everyone was on a particular date.'],
  ]},
  {title: 'Write in character and build your world', tools: [
    ['chats', 'Fake chats', 'Write texts or group chats with timestamps and emoji reactions. Export a still image, GIF or video.'],
    ['posts', 'Fake posts', 'Cast your OCs in a fictional social media thread. Add mentions and replies, then download the conversation as a PNG.'],
    ['glossary', 'Glossary', 'Give invented words a pronunciation, meaning and origin. Link root words to show how a name came together.'],
    ['playlists', 'Playlists', 'Make a soundtrack for each character and write down why each song fits.'],
  ]},
  {title: 'Play with dialogue and story ideas', tools: [
    ['who-said-it', 'Who said it?', 'Guess the speaker from dialogue in your book or quotes you’ve starred on character profiles.'],
    ['quiz', 'Which OC are you?', 'Write a personality quiz and match a friend’s answers to someone in your cast.'],
    ['tier-list', 'Tier list', 'Rename the rows and rank your cast by anything from magical power to who you’d trust with a secret.'],
    ['prompt-dice', 'Prompt dice', 'Roll a character, a place and a situation. Keep the parts you like and reroll the rest to start a scene.'],
  ]},
] as const;

const tools = studioGroups.flatMap(group => group.tools.map(([id,name]) => [id,name]));
export const studioDescription = `Bibliarch Activities, also called OC Studio, is a free browser workspace for original characters (OCs). Create a cast once and reuse it across ${tools.length} studios, from fake chats and relationship maps to printable paper toys, quizzes and cover design.`;
export const studioSchema = {
  '@type': 'WebApplication', '@id': 'https://bibliarch.com/oc-tools#app',
  name: 'Bibliarch Activities', alternateName: 'Bibliarch OC Studio', isAccessibleForFree: true, url: 'https://bibliarch.com/oc-tools',
  applicationCategory: 'DesignApplication', operatingSystem: 'Any', browserRequirements: 'Requires JavaScript',
  offers: {'@type':'Offer',price:'0',priceCurrency:'USD'},
  description: studioDescription + ' Sign in with a free Bibliarch account to use Activities and sync projects across devices.', image: 'https://bibliarch.com/oc-studio/share.png',
  featureList: ['Original character profiles', ...tools.map(([,name]) => name)],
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

export function StudioDirectory() {
  return <section id="studios">
    <h2>What can I do in Bibliarch Activities?</h2>
    {studioGroups.map(({title,tools}) => <div key={title}>
      <h3>{title}</h3>
      <ul className="seo-features">
        {tools.map(([id,name,description]) => <li key={id} id={id}>
          <strong><a href={studio+'#/studio/'+id}>{name}</a></strong>
          {description}
        </li>)}
      </ul>
    </div>)}
  </section>;
}
