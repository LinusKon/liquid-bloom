import { Vector3 } from 'three'
import { CAPACITY, rarities, species, type Collection } from './collection'
import { coastStart, isHaven } from './space'
import { animalKinds, MAX_FRIENDS, type Wildlife } from './wildlife'
import type { Walk } from './walk'

const element = (id: string) => document.getElementById(id)!

// The field guide belongs to the current world. An ordinary seed has the
// same rare varieties as the named coastal landings, but no fixed stair.
const rareHabitat=[
  'Under the trees','Along the shore','Open slopes','Deep in the woods','High ridges',
  'High ground','Forest clearings','Low banks','High ground','Forest clearings','Low banks',
  'Woodland paths','Low banks','Open high ground',
]
const coastHabitat=[
  'Path to Crystal Cove','Path to Ribbon Falls','Path to Amber Reef',
  'Crystal Cove · right steps','Ribbon Falls · left ramp','Amber Reef · left shelves',
  'Rainbell Wood · above','Pearl Terraces · above','Lantern Vale · above',
]

function tint(node: HTMLElement, kind: number) {
  const plant = species[kind]
  node.dataset.tier = String(plant.tier)
  node.style.setProperty('--tint',plant.tint)
  node.style.setProperty('--low',plant.low)
}

export function labelFlower(button: HTMLButtonElement, kind: number, picking: boolean) {
  const {name,tier} = species[kind]
  const label = button.querySelector<HTMLElement>('.flower-label')!
  tint(button,kind)
  const rarity = document.createElement('em')
  rarity.textContent = rarities[tier]
  label.replaceChildren(picking ? `Pick ${name}` : name,rarity)
  button.title = `${picking ? 'Pick ' : ''}${name} · ${rarities[tier]}`
  button.setAttribute('aria-label',button.title)
}

export class Fieldbook {
  private readonly entries: HTMLLIElement[] = []
  private readonly companions = element('companions')
  private readonly count = element('friend-count')
  private readonly stock = element('nectar-count')
  private readonly rewards = element('rewards')
  private readonly screen = new Vector3()
  private readonly blooms: {at:Vector3; born:number; node:HTMLElement}[] = []

  constructor(seed: number) {
    const coast=coastStart(seed)
    const havens=isHaven(coast)
    const list = element('kinds')
    const order = Array.from(species.keys()).sort((a,b)=>species[a].tier-species[b].tier || species[a].points-species[b].points)
    for (const i of order) {
      const plant = species[i]
      const row = document.createElement('li')
      const pip = document.createElement('i'), name = document.createElement('span')
      const rarity = document.createElement('em'), points = document.createElement('small')
      tint(row,i)
      pip.className = 'pip'
      name.textContent = plant.name
      if (plant.tier>=2) {
        const hint=document.createElement('b')
        const onPath=coast && i>=16 && (i<22 || havens)
        hint.textContent=i===5 ? 'Above the roots' : onPath ? coastHabitat[i-16] : rareHabitat[i-11]
        name.append(hint)
      }
      rarity.textContent = rarities[plant.tier]
      points.textContent = `+${plant.points}`
      row.append(pip,name,rarity,points)
      list.append(row)
      this.entries[i] = row
    }
  }

  collection({points,discoveries,trail}: Collection) {
    element('garden-tally').textContent = `${points} pts · ${discoveries.size} of ${species.length} kinds`
    for (const [i,row] of this.entries.entries()) {
      const {name,tier,points} = species[i]
      row.classList.toggle('missing', !discoveries.has(i))
      const habitat=row.querySelector('b')?.textContent
      row.setAttribute('aria-label',`${name} · ${rarities[tier]} · ${points} points · ${discoveries.has(i) ? 'collected' : habitat ?? 'not yet planted'}`)
    }
    element('trail').hidden = !trail
  }

  sites({plot,plots,canExpand}: Collection) {
    const list=element('garden-sites')
    element('garden-title').textContent=plots.length>1 ? 'My gardens' : 'My garden'
    const rows=plots.map(p=>{
      const row=document.createElement('button')
      const title=document.createElement('strong'), tally=document.createElement('small')
      const here=p===plot
      row.type='button'
      row.dataset.site=String(p.order)
      row.disabled=here
      row.setAttribute('aria-current',String(here))
      title.textContent=`Garden ${p.order}`
      tally.textContent=`${p.count}/${CAPACITY}`
      const status=document.createElement('span')
      status.textContent=here ? 'Here' : 'Visit'
      const buds=document.createElement('i')
      buds.style.setProperty('--progress',`${Math.min(1,p.count/CAPACITY)*100}%`)
      row.append(title,tally,status,buds)
      return row
    })
    list.replaceChildren(...rows)
    element('garden-hint').textContent=canExpand ? 'Start another garden to earn more nectar. Each garden gives one drop.'
      : `Fill all ${CAPACITY} spots in Garden ${plots.length} to collect nectar and start another garden.`
    element('garden-register').scrollTop=0
  }

  friendTally({friends,nectar}: Wildlife) {
    this.count.textContent = friends.length ? String(friends.length) : ''
    this.stock.hidden=!nectar
    this.stock.textContent=String(nectar)
    this.stock.title=`${nectar} ${nectar===1 ? 'drop' : 'drops'} of nectar`
    element('friends').setAttribute('aria-label',`Friends · ${friends.length} of ${MAX_FRIENDS} walking with you · ${this.stock.title}`)
    element('friends-note').textContent=friends.length===MAX_FRIENDS ? 'Say goodbye to make room. Old friends can rejoin for free.'
      : friends.length ? `${friends.length} of ${MAX_FRIENDS} walking with you. Tap a name for a closer look.`
        : 'Share nectar with a wild animal to walk together.'
    element('nectar-note').textContent=nectar ? `You have ${this.stock.title}.` : `Fill a garden with ${CAPACITY} flowers for one drop of nectar.`
  }

  friends({friends}: Wildlife) {
    this.companions.replaceChildren(...friends.map(a=>{
      const row = document.createElement('li'), name = document.createElement('button')
      const kind = document.createElement('small'), release = document.createElement('button')
      name.type = 'button'
      name.textContent = a.name
      name.dataset.portrait = a.id
      name.setAttribute('aria-label',`Look closely at ${a.name} · ${animalKinds[a.kind]}`)
      name.setAttribute('aria-haspopup','dialog')
      kind.textContent = animalKinds[a.kind]
      release.type = 'button'
      release.textContent = 'Say goodbye'
      release.dataset.release = a.id
      release.setAttribute('aria-label',`Say goodbye to ${a.name}`)
      name.append(kind)
      row.append(name,release)
      return row
    }))
  }

  // The number rises from the rooted flower, not the centre of the HUD. Two
  // quick plantings can overlap in time without overwriting the first score.
  earn(kind: number, at: Vector3, time: number) {
    const {points,tier,name} = species[kind]
    const node = document.createElement('div')
    const gain = document.createElement('strong'), label = document.createElement('span')
    tint(node,kind)
    gain.textContent = `+${points}`
    label.textContent = `${rarities[tier]} · ${name}`
    node.append(gain,label)
    this.rewards.append(node)
    this.blooms.push({at:at.clone(),born:time,node})
  }

  reset() {
    this.blooms.length = 0
    this.rewards.replaceChildren()
  }

  update(walk: Walk) {
    for (let i=this.blooms.length-1;i>=0;i--) {
      const {at,born,node} = this.blooms[i]
      const age = walk.time-born
      if (age>=2.14) {
        node.remove()
        this.blooms.splice(i,1)
        continue
      }
      const point = this.screen.subVectors(at,walk.world.origin)
      point.y+=1.23
      point.project(walk.camera)
      const rise = walk.reduced ? 0 : 28*(1-Math.exp(-4*age)) + age*14
      const x = Math.max(84,Math.min(innerWidth-84,(point.x+1)*innerWidth*.5))
      const y = Math.max(98,(1-point.y)*innerHeight*.5-rise)
      node.hidden = Math.abs(point.z)>1 || Math.abs(point.x)>1.1 || y>innerHeight
      node.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,-100%)`
      node.style.opacity = String(Math.min(1,age*7,(2.14-age)*2.5))
    }
  }
}
