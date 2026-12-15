import { expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';

import { ScheduleControl, TargetControl, ValueControl } from './WorkflowConfigControls';

test('daily schedule updates a web-compatible six-field cron', async () => {
  const onChange = jest.fn();
  await render(<ScheduleControl value="0 30 7 * * *" onChange={onChange} />);
  expect(screen.getByLabelText('Schedule time').props.value).toBe('07:30');
  await fireEvent.changeText(screen.getByLabelText('Schedule time'), '08:15');
  expect(onChange).toHaveBeenLastCalledWith('0 15 8 * * *');
  await fireEvent.changeText(screen.getByLabelText('Schedule time'), '25:00');
  expect(onChange).toHaveBeenLastCalledWith('');
  await fireEvent.changeText(screen.getByLabelText('Schedule time'), '09:15');
  await fireEvent.press(screen.getByText('Weekly'));
  await fireEvent.press(screen.getByText('Fri'));
  expect(onChange).toHaveBeenLastCalledWith('0 15 9 * * 5');
});

test('target selection uses the same group slug selector as the web editor', async () => {
  const onChange = jest.fn();
  await render(<TargetControl value='{"type":"device","ids":["old"],"custom":1}' onChange={onChange} devices={[{ id: 'lamp', name: 'Lamp' }]} groups={[{ id: 'living-lights', name: 'Living lights' }]} />);
  await fireEvent.press(screen.getByText('Lamp'));
  expect(JSON.parse(onChange.mock.calls[0][0] as string)).toMatchObject({ type: 'device', ids: ['old', 'lamp'], custom: 1 });
  await fireEvent.press(screen.getByText('Group'));
  await fireEvent.press(screen.getByText('Living lights'));
  expect(JSON.parse(onChange.mock.calls.at(-1)![0] as string)).toMatchObject({ type: 'selector', selector: 'group:living-lights' });
});

test('typed values produce JSON understood by workflow configuration', async () => {
  const onChange = jest.fn();
  function Harness() {
    const [value, setValue] = useState('true');
    return <ValueControl label="Value (JSON)" value={value} onChange={(next) => { setValue(next); onChange(next); }} />;
  }
  await render(<Harness />);
  await fireEvent.press(screen.getByLabelText('Value'));
  expect(onChange).toHaveBeenLastCalledWith('false');
  await fireEvent.press(screen.getByText('Text'));
  await fireEvent.changeText(screen.getByLabelText('Value (JSON)'), 'away');
  expect(onChange).toHaveBeenLastCalledWith('"away"');
});
