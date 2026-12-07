import { CARDS } from '@games/chaos-core';
import { MODEL_CREDITS } from '../models/modelCredits';
import { button, el } from './dom';
import './modelCreditsPane.css';

function creditLink(label: string, href: string, name: string) {
  const link = el('a');
  link.textContent = label;
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.setAttribute('aria-label', name);
  return link;
}

export const MODEL_CREDITS_PANEL_ID = 'cc-model-credits-panel';

export function modelCreditsPane(back: () => void) {
  const pane = el('section', 'cc-settings-group cc-model-credits');
  pane.id = MODEL_CREDITS_PANEL_ID;
  const top = el('div', 'cc-scard');
  const heading = el('h3', 'cc-cosmetic-heading', 'Credits');
  heading.id = 'cc-model-credits-heading';
  heading.tabIndex = -1;
  pane.setAttribute('aria-labelledby', heading.id);
  top.append(heading, el('p', 'cc-snote', 'Third-party battle models and the assets used to build them.'), button('Back to settings', 'small blue', back));
  pane.appendChild(top);
  if (!MODEL_CREDITS.length) {
    pane.appendChild(el('p', 'cc-scard', 'No third-party model credits in this build.'));
    return { pane, heading };
  }
  const list = el('ul', 'cc-model-credit-list');
  for (const credit of MODEL_CREDITS) {
    const name = CARDS[credit.cardId].name;
    const entry = el('li', 'cc-scard');
    const title = el('h4');
    title.textContent = name;
    const author = el('p');
    author.textContent = `${credit.assetTitle} (${credit.kind}) by ${credit.author}`;
    const changes = el('p', 'cc-snote');
    changes.textContent = `Changes: ${credit.changes}`;
    const links = el('div', 'cc-model-credit-links');
    links.append(
      creditLink('Source', credit.sourceUrl, `Source for ${credit.assetTitle}`),
      creditLink(credit.license, credit.licenseUrl, `${credit.license} licence for ${credit.assetTitle}`),
    );
    entry.append(title, author, changes, links);
    list.appendChild(entry);
  }
  pane.appendChild(list);
  return { pane, heading };
}
