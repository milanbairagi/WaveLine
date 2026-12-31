import jwt
import json
from django.db import transaction
from django.utils import timezone
from django.contrib.auth.models import AnonymousUser
from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncWebsocketConsumer
from rest_framework_simplejwt.tokens import UntypedToken
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from django.contrib.auth import get_user_model
from django.conf import settings

from accounts.models import PresenceConnection
from chats.models import Chat, Message
from chats.serializers import MessageSerializer


@database_sync_to_async
def get_chat_participant_ids(chat_id, user_id):
    chat = Chat.objects.filter(id=chat_id, participants__id=user_id).first()
    if chat is None:
        return []
    return list(chat.participants.values_list("id", flat=True))


def user_group_name(user_id):
    return f"user_{user_id}"


@database_sync_to_async
def register_presence(user_id, channel_name):
    with transaction.atomic():
        get_user_model().objects.select_for_update().get(id=user_id)
        PresenceConnection.objects.get_or_create(
            user_id=user_id,
            channel_name=channel_name,
        )


@database_sync_to_async
def unregister_presence(user_id, channel_name):
    with transaction.atomic():
        get_user_model().objects.select_for_update().get(id=user_id)
        deleted, _ = PresenceConnection.objects.filter(
            user_id=user_id,
            channel_name=channel_name,
        ).delete()
        if deleted and not PresenceConnection.objects.filter(user_id=user_id).exists():
            get_user_model().objects.filter(id=user_id).update(last_seen=timezone.now())
            return True
        return False


@database_sync_to_async
def get_user_chat_participant_ids(user_id):
    chat_ids = Chat.objects.filter(participants__id=user_id).values_list("id", flat=True)
    participant_ids = Chat.objects.filter(id__in=chat_ids).values_list(
        "participants__id",
        flat=True,
    )
    return list(set(participant_ids) - {user_id})


@database_sync_to_async
def get_presence_snapshot(user_id):
    chat_ids = Chat.objects.filter(participants__id=user_id).values_list("id", flat=True)
    participant_ids = set(
        Chat.objects.filter(id__in=chat_ids).values_list("participants__id", flat=True)
    ) - {user_id}
    users = get_user_model().objects.filter(id__in=participant_ids)
    online_user_ids = set(
        PresenceConnection.objects.filter(user_id__in=participant_ids)
        .values_list("user_id", flat=True)
    )
    return [
        {
            "user_id": user.id,
            "is_online": user.id in online_user_ids,
            "last_seen": user.last_seen.isoformat() if user.last_seen else None,
        }
        for user in users
    ]


@database_sync_to_async
def create_message(chat_id, user, content):
    """create a message in the chat"""
    try:
        chat = Chat.objects.get(id=chat_id)
        message = Message.objects.create(chat=chat, sender=user, content=content)
        # Serialize the message to return
        serializer = MessageSerializer(message)
        return serializer.data
    except Chat.DoesNotExist:
        raise ValueError("Chat does not exist")
    except Exception as e:
        raise ValueError(f"An error occurred while creating the message: {e}")
    
@database_sync_to_async
def get_valid_messages_ids(chat_id, message_ids, receiver_id):
    """Fetch message IDs that belong to the chat and were not sent by the receiver."""
    return list(
        Message.objects.filter(
            id__in=message_ids,
            chat__id=chat_id
        ).exclude(sender__id=receiver_id)
        .values_list('id', flat=True))

@database_sync_to_async
def set_messages_seen(chat_id, message_ids):
    Message.objects.filter(id__in=message_ids, chat__id=chat_id).update(status="seen")


class ChatConsumer(AsyncWebsocketConsumer):
    async def connect(self):
        self.user = None
        self.user_group = None
        await self.accept()
        # self.chat_id = self.scope.get("url_route", {}).get("kwargs", {}).get("chat_id")

    async def receive(self, text_data):
        data = json.loads(text_data)

        if data.get("type") == "auth":
            token = data.get("token")
            
            try:
                UntypedToken(token)
                decoded = jwt.decode(token, settings.SECRET_KEY, algorithms=["HS256"])
                user_id = decoded.get("user_id")
                authenticated_user = await database_sync_to_async(
                    get_user_model().objects.get
                )(id=user_id)
                if self.user and self.user.id != authenticated_user.id:
                    await self.send(json.dumps({"type": "error", "detail": "Unauthorized"}))
                    await self.close()
                    return
                self.user = authenticated_user
                user_id = self.user.id
                if not self.user or isinstance(self.user, AnonymousUser):
                    raise InvalidToken("User not found or not authenticated.")
                
                user_group = user_group_name(user_id)
                if self.user_group and self.user_group != user_group:
                    await self.channel_layer.group_discard(
                        self.user_group,
                        self.channel_name
                    )
                await self.channel_layer.group_add(
                    user_group,
                    self.channel_name
                )
                self.user_group = user_group
                await register_presence(user_id, self.channel_name)

                await self.send(json.dumps({
                    "type": "authenticated",
                    "user_id": user_id,
                    "presence": await get_presence_snapshot(user_id),
                }))

                for participant_id in await get_user_chat_participant_ids(user_id):
                    await self.channel_layer.group_send(
                        user_group_name(participant_id),
                        {
                            "type": "presence_update",
                            "user_id": user_id,
                            "is_online": True,
                            "last_seen": None,
                        },
                    )

            except (jwt.DecodeError, jwt.ExpiredSignatureError):
                await self.send(json.dumps({"type": "error", "detail": "Invalid token"}))
                await self.close()

            except (InvalidToken, TokenError):
                await self.send(json.dumps({"type": "error", "detail": "Unauthorized"}))
                await self.close()

        elif data.get("type") == "chat_message":
            if not self.user:
                await self.send(json.dumps({"type": "error", "detail": "User not authenticated"}))
                return
            
            chat_id = data.get("chat_id")
            content = data.get("content")
            participant_ids = await get_chat_participant_ids(chat_id, self.user.id)

            if not participant_ids:
                await self.send(json.dumps({"type": "error", "detail": "Access denied to chat"}))
                return
            
            # Create message using serializer
            message_data = await create_message(chat_id, self.user, content)

            # If message creation failed, send an error
            if not message_data:
                await self.send(json.dumps({"type": "error", "detail": "Failed to create message"}))
                return
            
            # Send the chat message to each participant's user group.
            for user_id in participant_ids:
                await self.channel_layer.group_send(
                    user_group_name(user_id),
                    {
                        "type": "chat_message",
                        "message_data": message_data,
                    }
                )
            
        elif data.get("type") == "messages_seen":
            if not self.user:
                await self.send(json.dumps({"type": "error", "detail": "User not authenticated"}))
                return
            
            chat_id = data.get("chat_id")
            message_ids = data.get("message_ids", [])
            participant_ids = await get_chat_participant_ids(chat_id, self.user.id)

            if not participant_ids:
                await self.send(json.dumps({"type": "error", "detail": "Access denied to chat"}))
                return

            # Validate message IDs belong to the chat and were not sent by this user
            valid_message_ids = await get_valid_messages_ids(chat_id, message_ids, self.user.id)
            
            # Update message statuses to 'seen'
            await set_messages_seen(chat_id, valid_message_ids)

            # Notify other participants about the seen status
            for user_id in participant_ids:
                await self.channel_layer.group_send(
                    user_group_name(user_id),
                    {
                        "type": "messages_seen",
                        "message_ids": valid_message_ids,
                        "user_id": self.user.id,
                    }
                )

        elif data.get("type") == "typing":
            if not self.user:
                await self.send(json.dumps({"type": "error", "detail": "User not authenticated"}))
                return

            chat_id = data.get("chat_id")
            participant_ids = await get_chat_participant_ids(chat_id, self.user.id)
            if not participant_ids:
                await self.send(json.dumps({"type": "error", "detail": "Access denied to chat"}))
                return

            for user_id in participant_ids:
                if user_id != self.user.id:
                    await self.channel_layer.group_send(
                        user_group_name(user_id),
                        {
                            "type": "typing_update",
                            "chat_id": chat_id,
                            "user_id": self.user.id,
                            "is_typing": bool(data.get("is_typing")),
                        },
                    )

        elif data.get("type") == "call":
            if not self.user:
                await self.send(json.dumps({"type": "error", "detail": "User not authenticated"}))
                return
                
            chat_id = data.get("chat_id")
            participant_ids = await get_chat_participant_ids(chat_id, self.user.id)

            if not participant_ids:
                await self.send(json.dumps({"type": "error", "detail": "Access denied to chat"}))
                return

            for user_id in participant_ids:
                await self.channel_layer.group_send(
                    user_group_name(user_id),
                    {
                        "type": "call_signal",
                        "payload": data,
                        "sender": self.channel_name,
                    }
                )

    async def disconnect(self, close_code):
        if self.user_group:
            user_id = self.user.id if self.user else None
            await self.channel_layer.group_discard(
                self.user_group,
                self.channel_name
            )
            if user_id and await unregister_presence(user_id, self.channel_name):
                for participant_id in await get_user_chat_participant_ids(user_id):
                    await self.channel_layer.group_send(
                        user_group_name(participant_id),
                        {
                            "type": "presence_update",
                            "user_id": user_id,
                            "is_online": False,
                            "last_seen": timezone.now().isoformat(),
                        },
                    )
        self.user_group = None
        self.user = None

    async def chat_message(self, event):
        message_data = event["message_data"]

        # Send the message to WebSocket
        await self.send(json.dumps({
            "type": "chat_message",
            "message": message_data
        }))
        
    async def messages_seen(self, event):
        message_ids = event["message_ids"]
        user_id = event["user_id"]

        # Send the seen update to WebSocket
        await self.send(json.dumps({
            "type": "messages_seen",
            "message_ids": message_ids,
            "user_id": user_id,
        }))

    async def presence_update(self, event):
        await self.send(json.dumps({
            "type": "presence_update",
            "user_id": event["user_id"],
            "is_online": event["is_online"],
            "last_seen": event["last_seen"],
        }))

    async def typing_update(self, event):
        await self.send(json.dumps({
            "type": "typing",
            "chat_id": event["chat_id"],
            "user_id": event["user_id"],
            "is_typing": event["is_typing"],
        }))

    async def call_signal(self, event):
        if event["sender"] == self.channel_name:
            # Ignore the signal if it's from the same sender
            return
        await self.send(text_data=json.dumps(event["payload"]))
