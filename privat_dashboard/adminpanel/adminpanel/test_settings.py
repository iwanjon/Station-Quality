"""Run with python manage.py test --settings=adminpanel.test_settings."""

import os

# Allow the admin tests to run on a checkout without a local .env.
os.environ.setdefault('SECRET_KEY', 'station-quality-test-key')
os.environ.setdefault('DATABASE_URL', 'sqlite://:memory:')

from .settings import *  # noqa: F403, E402

DATABASES = {'default': {'ENGINE': 'django.db.backends.sqlite3', 'NAME': ':memory:'}}
FORCE_SCRIPT_NAME = None
ADMIN_URL_PREFIX = ''
STATIC_URL = '/static/'
