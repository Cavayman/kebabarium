import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideTestI18n } from '../core/testing';
import { AuthUiStore } from './auth-ui.store';
import { AuthStore } from './auth.store';
import { adminGuard, authGuard } from './guards';

@Component({ template: '' })
class Blank {}

describe('route guards for guests', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideTestI18n(), provideRouter([
      { path: '', pathMatch: 'full', component: Blank },
      { path: 'me', canMatch: [authGuard], component: Blank },
      { path: 'admin', canMatch: [adminGuard], component: Blank },
      { path: '**', component: Blank },
    ])] });
    TestBed.inject(AuthStore).loaded.set(true);
  });

  it('offers sign-in when a guest opens the profile', async () => {
    await TestBed.inject(Router).navigateByUrl('/me');
    expect(TestBed.inject(Router).url).toBe('/');
    expect(TestBed.inject(AuthUiStore).loginOpen()).toBe(true);
  });

  it('does not advertise the admin page', async () => {
    await TestBed.inject(Router).navigateByUrl('/admin');
    expect(TestBed.inject(AuthUiStore).loginOpen()).toBe(false);
  });
});
