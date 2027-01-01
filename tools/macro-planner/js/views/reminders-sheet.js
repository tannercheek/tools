// How to make the Shortcut that "Send to Reminders" runs (SPEC §3.9), from the grocery list.

import { REMINDERS_SHORTCUT } from '../groceries.js';
import { secondaryButton } from '../ui/buttons.js';
import { openSheet } from '../ui/sheet.js';

// Each step is text, with what to find or type in Shortcuts in bold.
const bold = (text) => Object.assign(document.createElement('strong'), { textContent: text });
const stepParts = () => [
  ['In the Shortcuts app, make a new shortcut. Name it exactly ', bold(REMINDERS_SHORTCUT), '.'],
  ['Add ', bold('Split Text'), '. Set its text to ', bold('Shortcut Input'), ' and split by ', bold('New Lines'), '.'],
  ['Add ', bold('Repeat with Each'), ', using the split text.'],
  ['Inside the repeat, add ', bold('Add New Reminder'), '. Set the reminder to ', bold('Repeat Item'), ' and choose your list. A shared list works too.'],
];

function message(text) {
  const element = document.createElement('p');
  element.className = 'sheet__message';
  element.textContent = text;
  return element;
}

export function remindersSheet() {
  const steps = document.createElement('ol');
  steps.className = 'setup-steps';
  for (const parts of stepParts()) {
    const step = document.createElement('li');
    step.append(...parts);
    steps.append(step);
  }

  const sheet = openSheet({
    title: 'Set up Reminders',
    content: [
      message('Send to Reminders runs a shortcut on your iPhone. You make it once.'),
      steps,
      message('Sending twice adds everything twice. Checking something off in Reminders doesn’t check it off here.'),
      secondaryButton('Done', { block: true, onClick: () => sheet.close() }),
    ],
  });
}
