import type {workspaces} from './workspaces';

export default function WorkspaceArt({id}: {id: typeof workspaces[number]['id']}) {
  return (
    <div className="tool-art" aria-hidden="true">
      {id==='notes' && <>
        <span className="note-place"><img src="/images/vespera/Overlook.webp" alt=""/>Vespera</span>
        <span className="note-person"><img src="/images/vespera/Nelle-Rue.webp" alt=""/>Nelle Rue</span>
      </>}
      {id==='books' && <>
        <span className="cover-pages" />
        <img className="cover-front" src="/images/vespera/cover.svg" alt="" width="114" height="152"/>
      </>}
      {id==='oc' && <div className="activity-cast">
        {['Ari-Fen','Mara-Chestnut','Briony','Nelle-Rue'].map(name=>
          <span key={name}><img src={'/images/vespera/'+name+'.webp'} width="108" height="108" alt=""/></span>
        )}
      </div>}
    </div>
  );
}
