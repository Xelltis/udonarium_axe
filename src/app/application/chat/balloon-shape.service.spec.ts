import { TestBed } from '@angular/core/testing';
import { BalloonShapeService } from '@axe/application/chat/balloon-shape.service';
import { Config } from '@axe/domain/peer/config';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('BalloonShapeService', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
  });

  afterEach(() => {
    Config.instance.balloonsFollowWords = true;
  });

  it('has balloons follow the words until the room has them keep one shape, and again once it lets them', async () => {
    const service = TestBed.inject(BalloonShapeService);
    expect(service.followsWords()).toBe(true);

    Config.instance.balloonsFollowWords = false;
    expect(service.followsNow()).toBe(false);
    await Promise.resolve();
    expect(service.followsWords()).toBe(false);

    Config.instance.balloonsFollowWords = true;
    await Promise.resolve();
    expect(service.followsWords()).toBe(true);
  });
});
