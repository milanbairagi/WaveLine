from django.db import models
from django.contrib.auth.models import AbstractUser


class User(AbstractUser):
    phone_number = models.CharField(max_length=20, blank=True, null=True)
    last_seen = models.DateTimeField(blank=True, null=True)


class PresenceConnection(models.Model):
    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="presence_connections",
    )
    channel_name = models.CharField(max_length=255, unique=True)
