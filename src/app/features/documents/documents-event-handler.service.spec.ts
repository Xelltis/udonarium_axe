import { TestBed } from '@angular/core/testing';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import { DocumentsEventHandlerService } from '@axe/features/documents/documents-event-handler.service';
import { DocumentsInboxService } from '@axe/features/documents/documents-inbox.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('DocumentsEventHandlerService', () => {
  it('opens a PDF dropped on the table in the panel of documents, and takes nothing else there', async () => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    const show = vi.spyOn(TestBed.inject(RoomPanelService), 'show').mockImplementation(() => undefined);
    TestBed.inject(DocumentsEventHandlerService);
    const pdf = new File(['%PDF-1.7'], 'rules.pdf', { type: 'application/pdf' });

    await FileArchiver.instance.load([pdf, new File(['x'], 'memo.bin')]);

    expect(TestBed.inject(DocumentsInboxService).dropped()).toEqual([pdf]);
    expect(show.mock.calls).toEqual([['documents']]);
  });
});
